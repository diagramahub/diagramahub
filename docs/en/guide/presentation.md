# Presentation mode

Presentation mode hides the editor toolbar and the app sidebar so the diagram fills the window, ideal for reviewing it in a meeting or putting it on a projector.

## Entering and leaving

- Click **Present** in the editor's top bar.
- To leave, press ++esc++ or the close button (**Exit fullscreen (Esc)**) in the corner.

On entry the app sidebar hides automatically and comes back when you leave. A **Presentation Mode · Press Esc to exit** badge reminds you how to get back.

## Controls

During the presentation you get floating zoom controls:

| Control | Action |
|---|---|
| **Zoom out** / **Zoom in** | Zooms the diagram out or in; the current percentage is shown between them |
| **Fit to screen** | Fits the whole diagram in the window |

You can also zoom with the mouse wheel and drag the diagram to move it.

!!! tip "Set up the view before presenting"
    Close the panels you don't need (code, description, chat) before entering. Zoom and position are saved with each diagram: frame the diagram the way you want to show it and it will open that way next time. For a clean on-screen background, choose the color and pattern under **Appearance** (see [The editor](editor.md#appearance)).

## Presenting a folder or the whole project

To go through several diagrams as slides, open the explorer and choose where to start:

- **Present project**, in the explorer's header.
- **Present folder**, in a folder's menu (disabled when the folder has no diagrams).
- **Present from here**, in a diagram's menu.

Slides follow the explorer's order: folders first, then the root diagrams. The presentation opens with a cover slide and each folder gets a title slide. The selector in the header switches between **Whole project** and any folder with diagrams. The PDF of a project or folder uses the same order.

The current slide is kept in the page address: refreshing or sharing the link opens that same slide.

### Toolbar

A floating toolbar at the bottom gathers navigation (previous, overview and next), the drawing tools, the description and the zoom. Hovering a button shows its shortcut. In full screen, the toolbar and the cursor hide when you don't move them.

### Drawing on slides

Pick the **pen** (7 colors and 3 sizes), the **highlighter**, the **laser pointer** or the **eraser**, which removes whole strokes. Strokes are anchored to the diagram, so they stay on the same shapes when you zoom, go full screen or open the description. They last while the browser tab stays open. While a tool is on, dragging draws instead of moving the diagram or changing slides.

### Description

Show or hide the diagram's description with ++d++ or its button; a dot on the button means the slide has one. It can go beside or below the diagram, with larger or smaller text, and the presentation remembers your choice. On small screens it shows as a bottom panel.

### Keyboard shortcuts

Press ++question++ during the presentation to see the full list.

| Key | Action |
|---|---|
| ++right++ / ++space++ / ++page-down++ | Next slide |
| ++left++ / ++shift+space++ / ++backspace++ / ++page-up++ | Previous slide |
| ++home++ / ++end++ | First / last slide |
| ++g++ | Overview of every slide |
| ++p++ / ++h++ / ++l++ / ++e++ | Pen / highlighter / laser pointer / eraser |
| ++ctrl+z++ (++cmd+z++ on Mac) | Undo the last stroke |
| ++c++ | Clear the slide's drawings |
| ++d++ | Show or hide the description |
| ++plus++ / ++minus++ / ++0++ | Zoom in / out / reset |
| ++t++ | Show or hide the timer |
| ++b++ / ++period++ | Black screen |
| ++f++ | Browser full screen |
| ++esc++ | Put the drawing tool down, reset the zoom or leave, in that order |

On touch screens, swipe left or right to change slides. The first time you present, a hint explains the basic keys (or the swipe, on touch screens).

Leaving takes you back to the editor, on the last diagram shown.

## Presenting without the editor

To show a diagram to people without an account, create a link with **Share diagram**: the shared view is read-only. See [Sharing diagrams](sharing.md).
