"""
Boot the disposable Orionis application for Reactor and asset rendering.
"""

import asyncio
import json
import os
import sys
from pathlib import Path

from orionis import Application
from orionis.inertia.client.assets import load_assets
from orionis.inertia.client.paths import client_build, client_entry, development_origin
from orionis.localization.contracts.translator import ITranslator
from orionis.metadata import framework
from orionis.view.contracts.environment import IViewEnvironment
from orionis.vite import IVite

expected = os.environ["ORIONIS_FRAMEWORK_VERSION"]
if framework.VERSION != expected:
    message = f"Expected Orionis {expected}, got {framework.VERSION}."
    raise RuntimeError(message)
if source := os.environ.get("ORIONIS_FRAMEWORK_PATH"):
    module = Path(source) / "orionis/metadata/framework.py"
    if not module.samefile(framework.__file__):
        message = f"Expected {module}, imported {framework.__file__}."
        raise RuntimeError(message)

root = Path(__file__).resolve().parents[1]
app = Application(base_path=root)
app.create()


async def render() -> dict[str, object]:
    """
    Resolve browser assets or a public translation catalog through Orionis.

    Returns
    -------
    dict
        Asset metadata or an isolated catalog with server-rendered translations.
    """
    await app.boot()
    if sys.argv[1] == "i18n":
        translator = await app.make(ITranslator)
        return {
            "catalog": translator.catalog(("ui",), "es"),
            "greeting": translator.get("ui.greeting", "es", name="élena"),
            "counts": [
                translator.choice("ui.count", count, "es") for count in (0, 1, 15)
            ],
        }
    if sys.argv[1] == "inertia":
        assets = load_assets(
            root,
            entry=client_entry(app),
            build=client_build(app),
            dev_origin=development_origin(app),
            debug=app.isDebug(),
        )
        return {
            "tags": assets.tags,
            "version": assets.version,
            "files": sorted(assets.files),
        }
    async with app.beginScope():
        jinja = (await app.make(IViewEnvironment)).getJinjaEnvironment()
        template = jinja.from_string("{{ vite() }}")
        vite = await app.make(IVite)
        return {
            "tags": await template.render_async(),
            "version": await vite.version(),
        }


if __name__ == "__main__":
    sys.stdout.write(json.dumps(asyncio.run(render())))
