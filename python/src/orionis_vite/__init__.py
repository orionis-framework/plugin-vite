"""Expose Vite asset resolution and service registration for Orionis."""

from .assets import Vite, ViteError
from .config import ViteConfig, VitePaths
from .provider import ViteServiceProvider

__all__ = ["Vite", "ViteConfig", "ViteError", "VitePaths", "ViteServiceProvider"]
