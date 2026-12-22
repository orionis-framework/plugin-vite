"""Register Orionis Vite services, Jinja integration and the Reactor path command."""

import json
from typing import TYPE_CHECKING

from orionis.console.args.argument import Argument
from orionis.console.core.contracts.reactor import IReactor
from orionis.container.providers.service_provider import ServiceProvider
from orionis.view.contracts.environment import IViewEnvironment

from .assets import Vite
from .config import VitePaths

if TYPE_CHECKING:
    from markupsafe import Markup
    from orionis.foundation.contracts.application import IApplication


class VitePathsCommand:
    """Report application asset paths to Vite through Reactor."""

    def handle(self, paths: VitePaths, *, as_json: bool = False) -> int:
        """
        Write the resolved Vite paths as JSON to standard output.

        Parameters
        ----------
        paths : VitePaths
            Registered asset locations.
        as_json : bool, optional
            Omit indentation for machine consumption.

        Returns
        -------
        int
            Zero after writing the path document.
        """
        values = paths.as_dict()
        # The Node plugin reads this command's standard output directly.
        # Keep the payload free of console styling.
        payload = json.dumps(values, ensure_ascii=True, indent=None if as_json else 2)
        print(payload)  # noqa: T201
        return 0


class _TemplateVite:
    """Resolve the current request's Vite service for each Jinja invocation."""

    def __init__(self, app: IApplication) -> None:
        """
        Initialize the template helper.

        Parameters
        ----------
        app : ``IApplication``
            Container that manages request scopes.

        Returns
        -------
        None
            Store the application for later service resolution.
        """
        self.app = app
        """Resolve Vite through this application's active request scope."""

    async def __call__(self, *entries: str | list[str]) -> Markup:
        """
        Render Vite tags in the active request scope.

        Parameters
        ----------
        *entries : str or list[str]
            Entry paths as positional strings or a single flat list.

        Returns
        -------
        ``markupsafe.Markup``
            Stylesheets, module preloads and scripts for the selected entries.
        """
        service = await self.app.make(Vite)
        return await service.tags(*entries)

    async def asset(self, path: str) -> str:
        """
        Resolve a source asset in the active request scope.

        Parameters
        ----------
        path : str
            Relative source path or manifest key.

        Returns
        -------
        str
            Browser URL for the development or compiled asset.
        """
        service = await self.app.make(Vite)
        return await service.asset(path)

    async def react_refresh(self) -> Markup:
        """
        Render the React Refresh preamble for Jinja.

        Returns
        -------
        ``markupsafe.Markup``
            Initialization script for live development or empty markup.
        """
        service = await self.app.make(Vite)
        return await service.react_refresh()


class ViteServiceProvider(ServiceProvider):
    """Integrate Vite with the Orionis container, Jinja and Reactor."""

    def register(self) -> None:
        """
        Register asset locations and request-scoped Vite resolution.

        Returns
        -------
        None
            Bind the shared paths and the scoped ``orionis.vite`` alias.
        """
        self.app.instance(VitePaths, VitePaths.from_app(self.app))
        self.app.scoped(Vite, Vite, alias="orionis.vite")

    async def boot(self) -> None:
        """
        Install the Jinja helper and register the Vite path command.

        Returns
        -------
        None
            Expose ``vite`` to templates and ``vite:paths`` to Reactor.
        """
        environment = await self.app.make(IViewEnvironment)

        environment.addGlobal("vite", _TemplateVite(self.app))
        reactor = await self.app.make(IReactor)
        command = reactor.command("vite:paths", [VitePathsCommand, "handle"])
        command.description("Output the application's Vite asset paths.").timestamp(
            enabled=False
        )
        command.arguments(
            [
                Argument(
                    name_or_flags=["--json"],
                    action="store_true",
                    dest="as_json",
                    help="Print compact JSON for the Orionis Vite plugin.",
                )
            ]
        )
