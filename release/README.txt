PRYSMIX
=======
Look at pictures, drawings, 3D models, documents, comics and e-books, and play videos and
songs, all in one simple window.
Built by Tenuvah Designs. Version 1.12.0.

Prysmix only looks. It never changes your files. It never connects to the internet.

There is one download for each kind of computer:
- Windows: Prysmix-1.12.0-windows-x64.zip
- Linux:   Prysmix-1.12.0-linux-x64.zip
- Mac:     Prysmix-1.12.0-macos-arm64.zip (for Macs with Apple silicon)

The Linux and Mac versions are new in 1.5.0. Nobody has checked them on Linux or on a Mac
yet, so something may not work there. Windows is the version that has been checked.


1. START IT
-----------
1. Unzip the download. Put the Prysmix folder anywhere you like, even on a USB stick.
2. Open the folder and start Prysmix:
   - Windows: double-click prysmix.exe
   - Linux:   double-click prysmix, or run Prysmix/prysmix in a terminal
   - Mac:     double-click Prysmix.app (the first time, see "Mac only" below)
3. The Prysmix window opens. Drop a file on it, or press Ctrl+O.

There is nothing to install. Windows 11 already has what Prysmix needs.

Linux only: Prysmix needs WebKitGTK 4.1. Most Linux desktops already have it.
If Prysmix will not start, install it. On Debian or Ubuntu, type this in a terminal:

    sudo apt install libwebkit2gtk-4.1-0

Mac only: the first time, right-click Prysmix.app and choose Open, then click Open again.
The Mac blocks a plain double-click the first time, because Prysmix is not notarized by
Apple. On macOS 15 or later, right-click and Open no longer gets past this. Double-click
Prysmix.app once, close the message, then open System Settings, then Privacy & Security,
and click Open Anyway next to Prysmix. After that, a double-click opens it.
On a Mac, the keys in this guide use Ctrl too, not Cmd: press Ctrl+O to open a file, and
Ctrl+C to copy.

Only one Prysmix runs at a time. If you open another file, the same window comes to the front.


2. OPEN A FILE
--------------
Pick the way that is easiest for you:
- Double-click a file, if your computer opens that type of file with Prysmix.
- Drag a file onto the Prysmix window. If you drag a folder, Prysmix shows the first file in it.
- Click File, then Open. You can also press Ctrl+O.
- Click File, then Open Recent. It lists the last 10 files you opened.
- Right-click a file and choose Open with, then Prysmix. (See section 6.)

If Prysmix cannot show a file, it says why in a short sentence. The Edit button can
try your usual app instead.


3. STEP THROUGH A FOLDER
------------------------
Press the Left or Right arrow key to see the previous or next file in the same folder.
You can also click the arrows at the sides of the window.
- Files go in natural order, so img2 comes before img10.
- Pictures, drawings, 3D models, documents, comics, e-books, videos and songs all count.
- After the last file you go back to the first.
- Hidden files and sub-folders are skipped.

While a file is shown, the list follows its folder. Files copied in can be stepped to, a deleted
file is skipped, and if the shown file is deleted the next one shows. You don't need to reopen
anything.


4. LOOK CLOSER AT A PICTURE, DRAWING, 3D MODEL OR DOCUMENT
-----------------------------------------------------------
Pictures open as .png, .jpg, .jpeg, .jfif, .jpe, .pjpeg, .pjp, .gif, .apng, .webp, .svg,
.svgz, .bmp, .ico and .avif. Camera and other special picture types open too, such as .tif,
.tiff, .psd, .heic, .jxl, .exr, .cur, .dpx, .dng, .cr2, .nef and .arw. A camera's raw file
shows the picture the camera made of it, at once, if that is in the file. The .jfif, .jpe, .pjpeg and .pjp files are JPEG pictures and
open the same way as .jpg.

- Turn the mouse wheel to zoom in or out.
- Drag the picture to move it around.
- Press F to fit the whole picture in the window.
- Press 1 to see it at its real size.

Drawings (.dxf and .dwg files) open fitted in the window, on a light sheet.
- Drag the drawing to move it around.
- Turn the mouse wheel to zoom. It zooms toward the pointer.
- Press F or R, or click Fit, to fit the whole drawing in the window again.
- Press B, or click Dark / light sheet, to switch between a light and a dark sheet.
- Press L, or click Layers, to open the list of layers. Tick a layer to show it, or untick
  it to hide it. All shows every layer, and None hides every layer.
At the top left you can see where the pointer is in the drawing, and the zoom.

3D models open centred in the window, with soft light from several sides. These open as
3D models: .glb, .gltf, .obj, .fbx, .stl, .ply, .3mf, .dae, .3ds and .usdz. Gaussian
splat scans (.splat, .ksplat, .spz, and .ply files that hold a splat) open the same way,
and so do 3D CAD parts: .step, .stp, .iges, .igs, .brep and .brp.
- Drag with the left mouse button to turn the model around. It turns freely, all the way
  round in every direction, over the top and underneath, with no fixed "up".
- Drag with the right mouse button, or hold Shift and drag, to move it (pan).
- Turn the mouse wheel to zoom. It zooms toward the pointer.
- Press F to fit the whole model in the window again.
- Press Home, or click Reset view, to go back to how the model first opened.
- Press W, or click Textures, to show the model as a wireframe, and press it again to go back.
- Drag the Brightness slider to make the lighting stronger or softer.
- Press B, or click Background, to change the background to white, grey, black, and back to
  the usual colour.
- Press G, or click Grid, to show or hide the grid on the ground.
- Wireframe and Brightness do not apply to Gaussian splat scans, which carry their own colour.
- These choices stay the same from one 3D file to the next while Prysmix is open. They are not
  saved, so they start over the next time Prysmix starts.
- A model that has an animation plays it over and over.
- A model that needs its pictures (textures) or other files shows them only if they are in the
  same folder as the model, or in a folder below it. Prysmix never looks anywhere else, and
  never goes to the internet for them. If they are missing, the model still shows, plain.
- The first CAD part you open can take a few seconds longer, while Prysmix gets ready for it.
- A very large model, or one too big for your graphics card, shows a short message
  instead of freezing the window. If your computer's graphics cannot show 3D at all,
  Prysmix says so.

Documents open as read-only views. Prysmix never runs a document's code, never fetches
anything from the web, and never changes the file. A file over 50 MB (a PDF, over 1 GB)
shows a "too large" message instead.

PDF pages (.pdf)
- The pages scroll from top to bottom, and the first view fits the width of the page.
- The bar shows the page you are on, such as "3 / 12", with buttons to zoom out (-), zoom in
  (+) and Fit.
- Hold Ctrl and turn the mouse wheel to zoom. Press F, or click Fit, to fit the page width.
- Press Page Up or Page Down for the previous or next page. Press Home for the first page and
  End for the last.
- Forms and notes in the PDF are shown, but you cannot change them.
- A link to a web page opens in your usual browser, but only when you click it.
- A PDF with a password is not opened.
- Select text with the mouse and press Ctrl+C to copy it. Snip works on the pages too.

Markdown (.md, .markdown)
- Shown as the finished page (headings, lists, tables, code, quotes and pictures), never as the
  raw marks. There is no source view.
- Pictures show only if they are in the same folder as the file, or in a folder below it.
  A picture from the web, or from anywhere else, becomes a small empty box.
- A link to a web page opens in your usual browser when you click it. Any other link does nothing.

Comics (.cbz, .cbr, .cb7, .cbt)
- Shown a page at a time, in order. Zoom, move and Snip a page as you would a picture.
- Press Page Down or Page Up to turn the page, Home for the first page and End for the last,
  or use the buttons at the top right. The arrow keys go to the next file, as always.
- A comic with a password is not opened.

E-books (.epub, .mobi, .azw, .azw3, .fb2, .fbz)
- Shown a chapter at a time. Click Contents to see the list of chapters and go to one.
- Press Page Down to read on, a screen at a time and then into the next chapter, and Page Up
  to go back. Home goes to the start of the book and End to its end.
- Click A+ or A- for larger or smaller text, or hold Ctrl and turn the mouse wheel.
- A book bought with copy protection (DRM), as most from the Kindle shop are, is not opened.
- Nothing in a book runs, and nothing comes from the web. A link to a web page opens in your
  usual browser when you click it.
- Prysmix does not keep your place in a book. It opens at the start.

Web pages (.html, .htm): the safe preview
- Shown in a locked frame. No scripts run, and nothing comes from the web.
- Pictures and style sheets show only if they are in the same folder as the page, or in a folder
  below it. Everything else is left out, so a page can look plainer than it does in a browser.
  Web apps will not work, on purpose.
- A link to a web page opens in your usual browser when you click it. Any other link does nothing.

Text and code
- Plain text: .txt, .log, .cir, .sp, .ld, and subtitles (.srt, .vtt).
- Data files, with colours: .json (laid out neatly), .xml, .yaml, .yml, .ini, .toml.
- Programs, with colours: .js, .jsx, .ts, .tsx, .py, .c, .h, .cc, .cpp, .hpp, .cs, .java,
  .kt, .swift, .go, .rs, .rb, .php, .lua, .sh, .ps1, .bat, .css, .sql, .v, .vh, .sv,
  .svh (Verilog and SystemVerilog), .vhd, .vhdl (VHDL), .tcl, .xdc, .sdc, .asm, .s, .diff,
  .patch and .tex.
- Shown in a fixed-width font, with long lines wrapped.
- A .ts file is a video if it is an MPEG transport stream. Otherwise, if it reads as text,
  Prysmix shows it as TypeScript.
- A file with a zero byte inside it is not treated as text.

Word, Rich Text and OpenDocument text (.docx, .docm, .dotx, .dotm, .rtf, .odt)
- Shown as pages, fitted to the window's width. Hold Ctrl and turn the wheel, or click - or +,
  to zoom. Press F to fit the width again.
- A page may end at another place than it does in Word.
- Macros never run, and pictures that are only on the web are skipped.

Spreadsheets (.xlsx, .xls, .ods)
- Click a tab at the top to see another sheet. Sheets that the file hides are not listed.
- Cells show the last values worked out when the file was saved. Charts and colours are not shown.

Presentations (.pptx)
- Slides are one under another. Press Page Up or Page Down for the previous or next slide, and
  Home or End for the first or last.
- Animations are not played.

An office file with a password can't be opened, and neither can a damaged one: Prysmix
checks it first, so it never shows a wrong number from it.

Tables (.csv, .tsv)
- Shown as a table. The first row is the header. Quotes, commas, tabs and line breaks inside
  quotes are handled.
- Even a table of 100,000 rows scrolls smoothly.

In Markdown, web pages, e-books, office files, text and tables, select text with the mouse and press Ctrl+C to
copy it. On Windows, Snip copies a picture of any part of them. On Linux and Mac it is greyed out there.

These are not shown: .doc, .ppt, .xlsm and .odp. The Edit button opens them in your
usual app.

Other keys:
  Space   play or pause a video or song
  F1      show the Keys list
  Esc     cancel a Snip, or close the About, Keys or Make Default box

Repeat and Play next, beside Snip, choose what happens when a video or song ends.
Both start off. Prysmix remembers which one you turned on.


5. SNIP, EDIT AND SUPPORT
-------------------------
The bar at the bottom of the window has three buttons, and two
switches while a video or song is open (see Repeat and Play next, above).

Snip (or press S)
  Drag a box over part of what you see. When you let go, that part is copied.
  It works on pictures, videos, drawings, 3D models, comics and PDF pages. On Windows it
  works on every other document too.
  Paste it anywhere you like, such as an email or a document.
  To cancel, press Esc, right-click, or drag a very tiny box.
  Nothing is saved to your disk.

Edit
  Opens the file in the app your computer normally uses for that type of file.

Support
  Opens the Buy Me a Coffee page, in case you like Prysmix:
  https://www.buymeacoffee.com/tenuvahdesigns

The Help menu has four items:
- Buy Me A Coffee: opens the same page as Support.
- Keys: lists every key and mouse move in Prysmix. You can also press F1.
- Make Default: explains how to make Prysmix open a file type. (See section 6.)
- About Prysmix: shows the version, and the libraries Prysmix uses.


6. OPEN WITH, AND TAKING IT OUT
-------------------------------
On Linux, each time Prysmix starts, it adds itself to the Open with list for the file types
it can show. This is for you only. Prysmix is never made the app that opens a file type
unless you choose that yourself. A portable copy (section 8) does not add itself.

On Windows, Prysmix is always portable (section 8), so it does not add itself to Open with.
To open a file with it the first time, right-click the file, choose Open with, then Choose
another app, then Choose an app on your PC, and browse to prysmix.exe. After that it is
listed.

On a Mac, Prysmix writes nothing for this: its file types are listed inside Prysmix.app, and
Open With lists Prysmix once you have opened Prysmix.app once.

To use it, right-click a file and choose Open with, then Prysmix.

To choose what opens a file type: on Windows, go to Settings, then Apps, then Default apps.
Pick an app there and it opens that type by default. Prysmix never changes this for you.

Help, then Make Default, shows these steps. On Windows it also has a button that opens the
Default apps page for you. You still make the choice yourself. On Linux, right-click a file
in your file manager, choose Open with, then Set as default, and pick Prysmix. On a Mac,
select a file in Finder and choose File, then Get Info. Under Open with, choose Prysmix,
then click Change All.

To hide it on Windows, where you added it yourself: in Open with, then Choose another app,
Windows lists the apps you have chosen before; remove it as shown below to take it out.

To remove it for good, delete the Prysmix folder. On a Mac, move Prysmix.app to the Trash.
- Windows: if Prysmix still shows in Open with afterwards, remove its leftover entries
  under HKEY_CURRENT_USER\Software\Classes in Registry Editor.
- Linux: also delete this file:
    ~/.local/share/applications/com.tenuvahdesigns.prysmix.desktop


7. WHAT PRYSMIX KEEPS
---------------------
Prysmix remembers only two things: your last 10 files (File, Open Recent, then
Clear Recent forgets them) and the size and place of its window. It keeps them in your own
app-data folder. It writes no logs and no copies of your files. A portable copy keeps them
in its own folder instead. (See section 8.)

The window Prysmix shows its pages in is a web view (WebView2 on Windows, WebKit on Linux
and Mac), which keeps its own profile: a cache and its settings. On Windows, Prysmix is
always portable: its two things and the WebView2 profile are in the data folder next to
prysmix.exe (data\WebView2), and nothing goes in your AppData folder. Up to version 1.11,
Prysmix also unpacked itself into a .tjs folder in your user folder, once per version. On
Windows and Linux it no longer does, and it removes the copies those versions left there.

Keep everything that came in the zip together: on Windows and Linux, Prysmix doesn't start
without the app-files folder next to it.


8. CARRY PRYSMIX WITH YOU (PORTABLE)
------------------------------------
Prysmix can keep what it remembers in a folder next to it, so you can carry both on a
USB stick.

On Windows this is always on: Prysmix makes a folder called data next to prysmix.exe the
first time it starts, and keeps everything there. Keep Prysmix in a folder you can write
to, such as one in Documents or on a USB stick, not in Program Files. If it can't use its
data folder, it says so and does not start.

On Linux and Mac:
1. Close Prysmix.
2. Create the folder:
   - Linux:   a folder called Prysmix Data, next to the Prysmix folder (not inside it).
   - Mac:     first drag Prysmix.app once to another folder in Finder. Then create a folder
              called Prysmix Data next to Prysmix.app (not inside it).
3. Open Prysmix. It keeps your recent files and the place of its window in that folder.
   The first time, it starts empty.

- Always quit Prysmix before you move it or unplug the drive.
- On Windows and Linux, a portable copy does not appear under Open with.
- To go back to normal (Linux and Mac), remove the folder.


9. LICENCE AND SOURCE CODE
--------------------------
Prysmix is free software under the GNU General Public License version 3. The full text is
in LICENSE.txt. The licences of the libraries Prysmix uses are in THIRD_PARTY_LICENSES.txt.

The source code is in Prysmix-1.12.0-source.zip, which is offered next to this download.
It is also public at https://github.com/sckid1108/Prysmix. If you pass Prysmix on to
someone else, pass the source zip, or that link, on with it.
