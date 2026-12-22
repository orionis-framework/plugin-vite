"""Create the disposable Orionis application used by the provider tests."""

from pathlib import Path

from orionis import Application

from orionis_vite import ViteServiceProvider

app = Application(base_path=Path(__file__).resolve().parents[1])
app.withProviders(ViteServiceProvider)
app.create()
