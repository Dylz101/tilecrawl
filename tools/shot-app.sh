#!/bin/bash
# Regenerates shots/app at default settings (about 12 minutes in headless software GL).
cd "$(dirname "$0")/.."
M=tc1-dungeon-111211-amber-crypt-4821
SW=tc1-sewer-211211-rust-drain-77; TB=tc1-tomb-211211-sun-king-12; LV=tc1-lava-211212-ember-maw-9
S() { node tools/shot.cjs "dev/app.html?$1" "shots/app/$2.png" --wait 400000 --eval "__renderOnce()" 2>&1 | grep -E "^\[shot\]|pageerror"; }
S "code=$M&hud=1" dungeon-m-lamp-iso
S "code=$M&view=top" dungeon-m-lamp-top
S "code=$M&view=mini" dungeon-m-lamp-mini
S "code=$M&az=135&el=16&dist=6&tx=6&tz=7" dungeon-close-lowside
S "code=$M&az=330&el=30&dist=7&tx=17&tz=21" dungeon-close-entrance
S "code=$M&az=20&el=32&dist=7&tx=17&tz=7" dungeon-close-joints
S "code=$M&az=200&el=34&dist=8&tx=6&tz=6" dungeon-close-dais-stairs
S "code=$M&cutaway=1&az=140&el=40&dist=11&tx=6&tz=20" dungeon-close-raised-cutaway
S "code=$M&cutaway=1" dungeon-m-cutaway-iso
S "code=$M&cutaway=0.5" dungeon-m-halfwalls-iso
S "code=$M&secrets=1&az=350&el=40&dist=8&tx=7&tz=13" dungeon-close-gate-secret
S "code=$M&az=210&el=38&dist=8&tx=29&tz=12" dungeon-close-water
S "code=$M&mood=torch" dungeon-m-torch-iso
S "code=$M&mood=dark" dungeon-m-dark-iso
S "code=$M&mood=torch&az=60&el=45&dist=14&tx=28&tz=12" dungeon-torch-close
S "code=$SW" sewer-l-lamp-iso
S "code=$SW&mood=torch" sewer-l-torch-iso
S "code=$SW&mood=dark" sewer-l-dark-iso
S "code=$SW&cutaway=1&az=20&el=42&dist=12&tx=18&tz=27" sewer-close-channel-bridges
S "code=$TB" tomb-l-lamp-iso
S "code=$TB&mood=torch" tomb-l-torch-iso
S "code=$TB&mood=dark" tomb-l-dark-iso
S "code=$TB&az=10&el=35&dist=12&tx=22&tz=7" tomb-close-dais
S "code=$LV" lava-l-lamp-iso
S "code=$LV&mood=torch" lava-l-torch-iso
S "code=$LV&mood=dark" lava-l-dark-iso
S "code=tc1-cavern-211211-moss-hollow-5" cavern-l-lamp-iso
S "code=tc1-ice-211212-frost-rift-3" ice-l-lamp-iso
S "seed=amber-crypt-4821&style=dungeon&size=3&hud=1" dungeon-xl-lamp-iso
