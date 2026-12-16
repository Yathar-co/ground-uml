# dmgbuild settings for the macOS install window.
#   dmgbuild -s build/dmg-settings.py -D app=path/to/GroundUML.app -D background=build/dmg-background.tiff "GroundUML" out.dmg
# Writes the Finder layout directly, so it needs no Finder automation.
import os.path

app = defines["app"]  # noqa: F821 (provided by dmgbuild)

format = "UDZO"
files = [app]
symlinks = {"Applications": "/Applications"}
icon = os.path.join(app, "Contents", "Resources", "icon.icns")
background = defines["background"]  # noqa: F821

window_rect = ((200, 160), (660, 400))
default_view = "icon-view"
show_status_bar = False
show_tab_view = False
show_toolbar = False
show_pathbar = False
show_sidebar = False
icon_size = 112
text_size = 13
icon_locations = {
    os.path.basename(app): (170, 196),
    "Applications": (490, 196),
}
