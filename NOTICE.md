# Third party material

## Printer start and end code

The start, end and layer change G-code in `druckerprofile/` and the 3MF project templates in `vorlagen/` and `web/*_3mf.json` were taken from files exported with the official slicers:

* Bambu Studio, https://github.com/bambulab/BambuStudio, GNU AGPL 3.0
* OrcaSlicer, https://github.com/SoftFever/OrcaSlicer, GNU AGPL 3.0 (RatRig profile)

They are redistributed here under the same license. Placeholders were added so sliceup can fill in temperatures, bed size and layer count.

## three.js

The 3D preview loads three.js 0.160.0 from cdn.jsdelivr.net. three.js is MIT licensed, https://github.com/mrdoob/three.js. The offline file `sliceup_offline.html` contains a bundled copy of three.js under its MIT license:

```
The MIT License

Copyright © 2010-2024 three.js authors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.
```

## Inspiration

The print techniques were inspired by FullControl (https://fullcontrol.xyz) and OGcode. sliceup does not contain code from either project.
