"""Resolve the filesystem paths and URLs shared with the Vite plugin."""

from collections.abc import Mapping
from dataclasses import dataclass
from pathlib import Path
from typing import TYPE_CHECKING
from urllib.parse import urlsplit

if TYPE_CHECKING:
    from orionis.foundation.contracts.application import IApplication


@dataclass(frozen=True, kw_only=True)
class ViteConfig:
    """
    Define the asset locations that applications can override in ``config/vite.py``.

    Attributes
    ----------
    build_directory : str
        Directory relative to the public disk.
    hot_file : str
        Development marker path, relative to the application root or absolute.
    manifest_filename : str
        Manifest path relative to the build directory.
    """

    build_directory: str = "build"
    hot_file: str = "storage/framework/vite.hot"
    manifest_filename: str = ".vite/manifest.json"

    def __post_init__(self) -> None:
        """
        Validate the configured build paths and marker filename.

        Returns
        -------
        None
            Keep the validated settings unchanged.

        Raises
        ------
        ValueError
            If a build path is invalid or the marker lacks a filename.
        """
        for name in ("build_directory", "manifest_filename"):
            value = getattr(self, name)
            if (
                not isinstance(value, str)
                or not value
                or any(part in {"", ".", ".."} for part in value.split("/"))
                or any(c in value for c in "\\?#:")
                or any(c < " " for c in value)
            ):
                message = f"vite.{name} must be a relative POSIX path."
                raise ValueError(message)
        if (
            not isinstance(self.hot_file, str)
            or not self.hot_file.strip()
            or any(c < " " for c in self.hot_file)
            or not Path(self.hot_file).name
            or Path(self.hot_file).name == ".."
        ):
            message = "vite.hot_file must name a file."
            raise ValueError(message)


@dataclass(frozen=True, slots=True)
class VitePaths:
    """
    Store the Vite locations resolved for one Orionis application.

    Attributes
    ----------
    root : pathlib.Path
        Absolute application root.
    public_path : pathlib.Path
        Absolute directory of the public disk.
    public_url : str
        Browser URL prefix for the public disk.
    hot_file : pathlib.Path
        Absolute path to the development marker.
    development : bool
        Whether the application can use a live Vite server.
    build_directory : str
        Output directory relative to the public disk.
    manifest_filename : str
        Manifest path relative to the output directory.
    """

    root: Path
    public_path: Path
    public_url: str
    hot_file: Path
    development: bool
    build_directory: str = "build"
    manifest_filename: str = ".vite/manifest.json"

    @classmethod
    def from_app(cls, app: IApplication) -> VitePaths:
        """
        Resolve Vite settings and public disk locations during registration.

        Parameters
        ----------
        app : ``IApplication``
            Orionis application that provides paths and configuration.

        Returns
        -------
        VitePaths
            Locations and development mode shared across requests.

        Raises
        ------
        TypeError
            If a configured section is not a mapping.
        ValueError
            If a configured path or URL is invalid.
        """
        root = Path(app.basePath).absolute()
        disk = app.config("filesystems.disks.public")
        if disk is None:
            disk = {}
        if not isinstance(disk, Mapping):
            message = "filesystems.disks.public must be a mapping."
            raise TypeError(message)
        path = (root / disk.get("path", "storage/app/public")).absolute()
        url = disk.get("url", "/static").strip()
        parts = urlsplit(url)
        absolute = bool(parts.scheme or parts.netloc)
        if (
            parts.query
            or parts.fragment
            or "\\" in url
            or (
                absolute
                and (
                    parts.scheme not in {"https", "http"}
                    or not parts.hostname
                    or parts.username is not None
                )
            )
        ):
            message = "The public disk URL must be a path or an HTTP(S) base URL."
            raise ValueError(message)
        if not absolute:
            url = "/" + url.strip("/")
        # Registration runs before Orionis caches its environment flags.
        env = app.config("app.env")
        development = str(getattr(env, "value", env)).casefold() == "development"
        options = app.config("vite")
        if options is not None and not isinstance(options, Mapping):
            message = "vite must be a mapping."
            raise TypeError(message)
        settings = ViteConfig(**(options or {}))
        return cls(
            root=root,
            public_path=path,
            public_url=url.rstrip("/") or "/",
            hot_file=(root / settings.hot_file).absolute(),
            development=development,
            build_directory=settings.build_directory,
            manifest_filename=settings.manifest_filename,
        )

    def as_dict(self) -> dict[str, str]:
        """
        Serialize the path settings for the Vite plugin.

        Returns
        -------
        dict[str, str]
            Camel-case fields emitted by ``vite:paths``.
        """
        return {
            "root": str(self.root),
            "publicPath": str(self.public_path),
            "publicUrl": self.public_url,
            "hotFile": str(self.hot_file),
            "buildDirectory": self.build_directory,
            "manifestFilename": self.manifest_filename,
        }
