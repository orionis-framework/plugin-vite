"""Resolve Vite entry points and build their HTML from one request-local snapshot."""

import asyncio
import hashlib
import json
import os
import time
from dataclasses import dataclass
from pathlib import PurePosixPath
from typing import TYPE_CHECKING
from urllib.parse import quote, urlsplit

from markupsafe import Markup

# Orionis resolves the constructor annotation when creating scoped services.
from .config import VitePaths  # noqa: TC001

if TYPE_CHECKING:
    from collections.abc import Iterator


class ViteError(RuntimeError):
    """Report an invalid asset path or an unusable Vite manifest."""


_STYLE_EXTENSIONS = {
    ".css",
    ".scss",
    ".sass",
    ".less",
    ".styl",
    ".stylus",
    ".pcss",
    ".postcss",
    ".sss",
}
"""Identify inputs that require a stylesheet link during development."""
_HOT_TTL = 20
"""Limit the accepted age of a development marker in seconds."""


def _relative(path: object) -> str:
    """
    Validate a path before joining it to a Vite base URL.

    Parameters
    ----------
    path : object
        Candidate source path or build output.

    Returns
    -------
    str
        Validated relative POSIX path.

    Raises
    ------
    ViteError
        If the path contains traversal, URL delimiters or control characters.
    """
    if (
        not isinstance(path, str)
        or not path
        or any(part in {"", ".", ".."} for part in path.split("/"))
        or any(c in path for c in "\\?#:")
        or any(c < " " or c == "\x7f" for c in path)
    ):
        message = f"Expected a relative POSIX asset path, got {path!r}."
        raise ViteError(message)
    return path


def _paths(value: object, field: str) -> tuple[str, ...]:
    """
    Validate and deduplicate a list of Vite paths in source order.

    Parameters
    ----------
    value : object
        Parsed field from a manifest or development marker.
    field : str
        Field name used in validation errors.

    Returns
    -------
    tuple[str, ``...``]
        Unique paths in their original order.

    Raises
    ------
    ViteError
        If the field is not a list of relative paths.
    """
    if not isinstance(value, list):
        message = f"The Vite {field} field must be a list."
        raise ViteError(message)
    return tuple(dict.fromkeys(_relative(item) for item in value))


def _static_chunks(
    chunks: dict, entries: tuple[str, ...]
) -> Iterator[tuple[dict, bool]]:
    """
    Traverse static imports in manifest order without following cycles.

    Parameters
    ----------
    chunks : dict
        Parsed manifest indexed by source keys.
    entries : tuple[str, ``...``]
        Selected entry points in rendering order.

    Yields
    ------
    tuple[dict, bool]
        Manifest chunk and whether the caller selected it explicitly.

    Raises
    ------
    ViteError
        If a static dependency is missing or malformed.
    """
    visited: set[str] = set()
    pending = [(key, True) for key in reversed(entries)]
    while pending:
        key, entry = pending.pop()
        if not entry and key in visited:
            continue
        chunk = chunks.get(key)
        if not isinstance(chunk, dict):
            message = f"Missing or invalid manifest chunk {key!r}."
            raise ViteError(message)
        # An earlier import can also be a requested script in its own right.
        yield chunk, entry
        if key not in visited:
            visited.add(key)
            imports = _paths(chunk.get("imports", []), "imports")
            pending.extend((dependency, False) for dependency in reversed(imports))


@dataclass(frozen=True, slots=True)
class _Snapshot:
    """
    Keep a request's development marker or build manifest consistent.

    Attributes
    ----------
    base : str
        URL prefix for this set of assets.
    entries : tuple[str, ``...``]
        Available entry paths in discovery order.
    chunks : dict or None
        Manifest records or None when using a live server.
    version : str or None
        Manifest digest or None for live development.
    """

    base: str
    entries: tuple[str, ...]
    chunks: dict | None
    version: str | None

    def url(self, file: str) -> str:
        """
        Encode an asset path relative to this snapshot's base URL.

        Parameters
        ----------
        file : str
            Validated relative path.

        Returns
        -------
        str
            Browser URL with path separators preserved.
        """
        return self.base + quote(file, safe="/@-._~")

    def asset(self, source: str) -> str:
        """
        Resolve an asset by manifest key or unique source path.

        Parameters
        ----------
        source : str
            Validated relative source path.

        Returns
        -------
        str
            Asset URL for the current snapshot.

        Raises
        ------
        ViteError
            If the source is missing, ambiguous or mapped to an invalid file.
        """
        if self.chunks is None:
            return self.url(source)
        chunk = self.chunks.get(source)
        if isinstance(chunk, dict):
            return self.url(_relative(chunk.get("file")))
        # Vite can use a separate manifest key for a source asset.
        files = {
            _relative(asset.get("file"))
            for asset in self.chunks.values()
            if isinstance(asset, dict) and asset.get("src") == source
        }
        if len(files) == 1:
            return self.url(files.pop())
        if files:
            message = (
                f"Multiple manifest files have source {source!r}. "
                "Select an explicit manifest key."
            )
        else:
            message = (
                f"Unknown Vite asset {source!r}. "
                "Include the source in the build as an emitted asset."
            )
        raise ViteError(message)

    def selected(self, entries: tuple[str, ...]) -> tuple[str, ...]:
        """
        Validate requested entries and select the only default when available.

        Parameters
        ----------
        entries : tuple[str, ``...``]
            Requested entry paths, possibly empty.

        Returns
        -------
        tuple[str, ``...``]
            Unique entry paths in request order.

        Raises
        ------
        ViteError
            If the default is ambiguous or a requested entry is unknown.
        """
        if not entries:
            if len(self.entries) == 1:
                return self.entries
            message = (
                "Select an explicit Vite entry. "
                f"Available entries: {', '.join(self.entries) or '(none)'}"
            )
            raise ViteError(message)
        for entry in entries:
            if entry not in self.entries:
                message = (
                    f"Unknown Vite entry {entry!r}. "
                    f"Available entries: {', '.join(self.entries)}"
                )
                raise ViteError(message)
        return tuple(dict.fromkeys(entries))

    def tags(self, entries: tuple[str, ...]) -> Markup:
        """
        Render tags for the selected entries and their static dependencies.

        Parameters
        ----------
        entries : tuple[str, ``...``]
            Entry paths in the requested rendering order.

        Returns
        -------
        ``markupsafe.Markup``
            Deduplicated stylesheets, module preloads and scripts.
        """
        selected = self.selected(entries)
        # Keep each group in discovery order and load styles before scripts.
        styles: dict[str, None] = {}
        scripts: dict[str, None] = {}
        preloads: dict[str, None] = {}
        if self.chunks is None:
            scripts["@vite/client"] = None
            for entry in selected:
                target = (
                    styles
                    if PurePosixPath(entry).suffix.lower() in _STYLE_EXTENSIONS
                    else scripts
                )
                target[entry] = None
        else:
            for chunk, entry in _static_chunks(self.chunks, selected):
                file = _relative(chunk.get("file"))
                if PurePosixPath(file).suffix.lower() == ".css":
                    styles[file] = None
                elif entry:
                    scripts[file] = None
                else:
                    preloads[file] = None
                styles.update(dict.fromkeys(_paths(chunk.get("css", []), "css")))

        tags = [
            *(
                Markup('<link rel="stylesheet" href="{}">').format(self.url(path))
                for path in styles
            ),
            *(
                Markup('<link rel="modulepreload" href="{}">').format(self.url(path))
                for path in preloads
                if path not in scripts
            ),
            *(
                Markup('<script type="module" src="{}"></script>').format(
                    self.url(path)
                )
                for path in scripts
            ),
        ]
        return Markup("\n").join(tags)


def _development(paths: VitePaths) -> _Snapshot | None:
    """
    Read a recent development marker and validate its server metadata.

    Parameters
    ----------
    paths : VitePaths
        Application paths containing the marker location.

    Returns
    -------
    _Snapshot or None
        Live asset metadata or None for a missing, stale or invalid marker.
    """
    try:
        with paths.hot_file.open("rb") as marker:
            age = time.time() - os.fstat(marker.fileno()).st_mtime
            if not 0 <= age <= _HOT_TTL:
                return None
            value = json.load(marker)
        if (
            not isinstance(value, dict)
            or type(value.get("schema")) is not int
            or value["schema"] != 1
            or not isinstance(value.get("instance"), str)
            or not value["instance"].strip()
        ):
            return None
        base = value.get("baseUrl")
        if not isinstance(base, str) or not base.endswith("/") or "\\" in base:
            return None
        parts = urlsplit(base)
        if (
            parts.scheme not in {"http", "https"}
            or not parts.hostname
            or parts.username is not None
            or parts.query
            or parts.fragment
            or any(c.isspace() or c < " " for c in base)
        ):
            return None
        entries = _paths(value.get("entries"), "entries")
        return _Snapshot(base, entries, None, None) if entries else None
    except FileNotFoundError, ValueError, ViteError:
        return None


def _load(paths: VitePaths) -> _Snapshot:
    """
    Load the active development marker or the compiled manifest.

    Parameters
    ----------
    paths : VitePaths
        Application paths and permission to use the development server.

    Returns
    -------
    _Snapshot
        Asset metadata for one request.

    Raises
    ------
    ViteError
        If the required manifest is missing or invalid.
    """
    if paths.development and (hot := _development(paths)) is not None:
        return hot
    manifest = paths.public_path / paths.build_directory / paths.manifest_filename
    try:
        raw = manifest.read_bytes()
        chunks = json.loads(raw)
    except FileNotFoundError as exc:
        action = "Run the Vite production build."
        if paths.development:
            action = "Start the Vite dev server or build the assets."
        message = f"Missing Vite manifest at {manifest}. {action}"
        raise ViteError(message) from exc
    except ValueError as exc:
        message = f"Invalid JSON in Vite manifest {manifest}."
        raise ViteError(message) from exc
    if not isinstance(chunks, dict):
        message = f"Expected a JSON object in Vite manifest {manifest}."
        raise ViteError(message)
    entries = tuple(
        _relative(key)
        for key, chunk in chunks.items()
        if isinstance(chunk, dict) and chunk.get("isEntry") is True
    )
    return _Snapshot(
        f"{paths.public_url.rstrip('/')}/{paths.build_directory}/",
        entries,
        chunks,
        hashlib.sha256(raw).hexdigest(),
    )


class Vite:
    """Resolve browser assets lazily within a single request scope."""

    def __init__(self, paths: VitePaths) -> None:
        """
        Initialize a request-scoped asset resolver.

        Parameters
        ----------
        paths : VitePaths
            Application asset locations and development mode.

        Returns
        -------
        None
            Prepare the lock and an empty snapshot for the first lookup.
        """
        self._paths = paths
        """Locate this application's development and production assets."""
        self._snapshot: _Snapshot | None = None
        """Cache the selected assets until the request ends."""
        self._lock = asyncio.Lock()
        """Serialize concurrent attempts to load the first snapshot."""

    async def _current(self) -> _Snapshot:
        """
        Load the request snapshot once across concurrent lookups.

        Returns
        -------
        _Snapshot
            Shared metadata loaded outside the event loop.
        """
        if self._snapshot is None:
            async with self._lock:
                if self._snapshot is None:
                    self._snapshot = await asyncio.to_thread(_load, self._paths)
        return self._snapshot

    async def tags(self, *entries: str | list[str]) -> Markup:
        """
        Render HTML for the selected Vite entries.

        Parameters
        ----------
        *entries : str or list[str]
            Pass path strings or one flat list. Omit entries to select the
            sole configured entry. Pass an empty list to skip asset lookup.

        Returns
        -------
        ``markupsafe.Markup``
            Template-safe asset tags in dependency order.

        Raises
        ------
        TypeError
            If the selection mixes lists and strings or contains nonstrings.
        ViteError
            If an entry or dependency cannot be resolved.
        """
        if len(entries) == 1 and isinstance(entries[0], list):
            paths = tuple(entries[0])
            if not paths:
                return Markup("")
        else:
            paths = entries

        selected = []
        for index, path in enumerate(paths):
            if not isinstance(path, str):
                message = (
                    "Pass Vite entries as individual path strings "
                    "or one flat list of strings. "
                    f"Entry {index + 1} is {type(path).__name__}."
                )
                raise TypeError(message)
            selected.append(_relative(path))
        return (await self._current()).tags(tuple(selected))

    async def version(self) -> str | None:
        """
        Return the version of the active build.

        Returns
        -------
        str or None
            SHA-256 digest of the manifest or None for live development.
        """
        return (await self._current()).version

    async def asset(self, path: str) -> str:
        """
        Resolve the browser URL of a source asset.

        Parameters
        ----------
        path : str
            Relative source path or explicit manifest key.

        Returns
        -------
        str
            Source URL in development or fingerprinted URL from the build.

        Raises
        ------
        ViteError
            If the path is invalid or the manifest cannot identify one file.
        """
        source = _relative(path)
        return (await self._current()).asset(source)

    async def react_refresh(self) -> Markup:
        """
        Generate the React Refresh preamble to place before entry scripts.

        Returns
        -------
        ``markupsafe.Markup``
            Module script for a live development server or empty markup.
        """
        if not self._paths.development:
            return Markup("")
        snapshot = await self._current()
        if snapshot.chunks is not None:
            return Markup("")
        # Encode a JavaScript string and prevent URL text from closing the script.
        runtime = json.dumps(snapshot.url("@react-refresh")).replace("<", "\\u003c")
        return Markup(  # noqa: S704 - the only variable is the escaped JSON string.
            '<script type="module">\n'
            f"import RefreshRuntime from {runtime};\n"
            "RefreshRuntime.injectIntoGlobalHook(window);\n"
            "window.$RefreshReg$ = () => {};\n"
            "window.$RefreshSig$ = () => (type) => type;\n"
            "window.__vite_plugin_react_preamble_installed__ = true;\n"
            "</script>"
        )
