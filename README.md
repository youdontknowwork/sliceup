<p align="center"><img src="logo/sliceup_logo_128.png" width="96" alt="sliceup logo"></p>

# sliceup

**Non planar 3D printing in your browser. One continuous strand, no flat layers.**

sliceup does not cut an STL into slices. You draw a shape (side profile, outline, twist, pattern) and sliceup writes the toolpath directly, segment by segment: cross section, flow, speed, fan and temperature are set for every single move. The result is a ready to print file with the full start and end code of your printer.

**Try it:** https://sliceup.xyz (no install, no account, runs fully in your browser)

![sliceup: draw the shape](docs/images/shape.jpg)

![sliceup: the toolpath of a Wave lamp shade](docs/images/toolpath.jpg)

[![Support sliceup on Ko-fi](https://img.shields.io/badge/Support%20sliceup-Ko--fi-ff5e5b?logo=ko-fi&logoColor=white)](https://ko-fi.com/sliceup)

## Print modes

| Mode | What it does |
| --- | --- |
| Still | Smooth spiral, like vase mode |
| Sinus | The layer height waves up and down along the path |
| Vortex | Loops pushed outward |
| Wave | Strands drawn freely through the air in zigzag fields, each row lands with a foot on the row below. Single, double or triple rounds |

Plus a solid bottom as one spiral per layer, a lamp socket opening, and an optional lamp foot and diffuser.

## Printers

| Printer | Status |
| --- | --- |
| Bambu Lab A1, A1 mini, A2L, X2D (left nozzle) | Printed and confirmed |
| RatRig V-Core 4 500 (Klipper, 2.4 nozzle) | Printed and confirmed |
| Bambu Lab X2D right nozzle, P1S, P2S, X1C, H2S, H2D, H2C | Not yet printed, start code taken from the official slicer |

On the page: nozzles 0.4 and 0.8 (2.4 on the RatRig), materials PLA and PETG. ASA is a beta on the X2D left nozzle with a 0.8 nozzle in Wave mode, not yet printed from the page. Bambu printers get a `.gcode.3mf` you can drop into Bambu Studio or send straight to the printer. The command line also knows the 0.6 nozzle and can add other printers by importing a G-code file exported from their slicer (`node cli.js drucker-import`).

sliceup is a public beta. Every print mode was confirmed by real test prints, but your printer, filament and room are different. Watch the first layers.

## Safety

- sliceup writes raw G-code. It bypasses the checks your slicer would do. sliceup runs its own checks (build volume, temperatures, flow, end code clearance), but you use the files at your own risk.
- Stay with the printer for the first print of every new shape, printer or material.
- Turning off the Bambu monitoring switch also turns off spaghetti detection, filament runout, tangle and clog detection.
- Lamp parts: use low power LED bulbs only and keep a gap between bulb and wall. PLA softens from about 55 °C, PETG and ASA take more heat. Have a qualified person do the mains wiring.

## Run it locally

Plain JavaScript (ES modules), no dependencies, Node 22 or newer.

```sh
npm test
node cli.js --help
node cli.js lace --printer A1MINI --nozzle 0.8 --material PLA
```

Build the web page (esbuild and three.js are only needed at build time):

```sh
npm install
npm run build
npx serve out/web
```

`out/web` is the page, `sliceup_offline.html` is a single file version that works without internet.

Technical notes in German (segment model, formulas, Bambu file format, safety checks): [docs/TECHNICAL.de.md](docs/TECHNICAL.de.md).

## Feedback

Made something with sliceup, or did a print fail? Use the camera button on the page: add a photo, say what happened and press Send. Your settings go along automatically. You can also write to prints@sliceup.xyz. Issues and ideas are welcome here on GitHub.

## Support

sliceup is free and stays free. If it saved you time or you just like it, you can [buy me a coffee on Ko-fi](https://ko-fi.com/sliceup). It helps cover the work and the computing costs.

## Contributing

Pull requests are welcome. Please read [CONTRIBUTING.md](CONTRIBUTING.md) first: by contributing you agree to the contributor terms there.

## License

sliceup is free software under the [GNU Affero General Public License v3.0](LICENSE). You may use, study, change and share it. If you run a changed version as a service for others, you must offer them its source code too.

sliceup claims no rights to the files you produce with it (G-code, 3MF). Note that their start and end code comes from the printer profiles named below.

## Credits

Inspired by [FullControl](https://fullcontrol.xyz) and OGcode. sliceup contains no code from either project.

Printer start and end code comes from the official printer profiles of [Bambu Studio](https://github.com/bambulab/BambuStudio) and [OrcaSlicer](https://github.com/OrcaSlicer/OrcaSlicer), both AGPL 3.0. The 3D preview uses [three.js](https://threejs.org) (MIT), bundled into the page. See [NOTICE.md](NOTICE.md).

Bambu Lab, RatRig and the printer names are trademarks of their owners. sliceup is not affiliated with them.
