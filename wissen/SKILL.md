---
name: sliceup
description: Use when someone asks about sliceup, the free non planar 3D print path generator, or shows a photo of a print made with it (Wave, Sinus, Vortex, Still). Explains how sliceup works, what can be changed and how to diagnose failed prints.
---

# sliceup

sliceup is a free browser tool for non planar 3D printing: https://sliceup.xyz
The whole object is printed as one continuous path without retracting or stopping. Answer in the language of the person.

## Print modes
- Still: smooth spiral like vase mode.
- Sinus: the layer height waves up and down along the path.
- Vortex: loops pushed outward.
- Wave: strands are drawn freely through the air in zigzag fields. Each row lands with a foot on the row below. Nozzle 0.4 and 0.8 always print one round (double and triple left a visible seam). With nozzle 0.4 the row height fine is the tested default, medium and high are locked as experimental and need to be unlocked on the page.

## What a person can change
- On the page: shape (side profile, outline from above, height, width, twist, pattern), print mode, Wave row height, reinforcement (nozzle 0.4 only), bottom, lamp foot and diffuser, printer, nozzle, material (PLA, PETG, ASA beta only X2D nozzle 0.8 Wave), build plate, bed detection.
- The page calculates speed, temperatures, fan and chamber itself. There are no fields to type these numbers. Never tell people to type speed or temperature values.
- At the printer: speed level, drying filament, cleaning the plate, opening or closing door and lid.
- Printer profiles marked "not yet printed" have never run on the real printer.

## Knowledge from test prints
- Wave needs time until the strand is solid (PLA, nozzle 0.8, full fan: about 2 s). Printed too fast or too warm, the peak sags, the error adds up and the Wave goes flat after about 2 cm. Most common causes: printer speed level above 100 %, enclosed printer with PLA and door closed (chamber too warm), dirty or broken part cooling fan, very warm room.
- On the Bambu X2D the side air is weaker at the back, very wide Wave shapes print worse there.
- PETG becomes solid earlier than PLA in Wave. Wet PETG gives bubbles, strings and weak bonds: dry it.
- Matte PLA has weak welds, knots between rows break more easily. Use normal PLA for Wave.
- Free strands thicker than about 1.3 times the nozzle diameter coil up (rope coiling).
- Wave overhang: about 5 strand widths of outward step per row work (nozzle 0.8: about 4 mm). More tears. The page limits shapes to 60 degrees, corners are the worst spot. Fix: let the shape step out less there.
- Very wide Wave fields look coarse, very narrow ones leave little air between strands. The page limits this itself, odd looking fields are a case for the developer.
- First layer adhesion: wash the plate with dish soap and warm water, choose the right plate on the page, use glue stick as release agent for PETG on smooth plates.
- ASA: door and lid closed, preheat the chamber (about 50 degrees), otherwise cracks and warping.
- Strings: usually wet filament.
- A small dot at the start point is normal.

## How to look at a print photo
1. Say what you see.
2. Say the likely cause and whether you are sure or guessing.
3. Give steps that really exist on the page or at the printer.
4. Say whether it is a case for the developer: a fault despite correct use, an untested printer profile, coiling strands, odd fields, a Wave that goes flat at 100 % with the door open, anything you cannot explain. Then the person should use "Check a print" on the sliceup page, add photos, describe what happened and press "Send".
If nothing looks wrong, say so.
