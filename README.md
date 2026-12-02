# Antigravity Doc Editor

A lightweight Antigravity side-pane UI plugin (`sidecar`) for collaboratively editing local Markdown artifacts and leaving inline review comments.

## Features

- **Side-pane Markdown Editor**: Split / Edit / Preview modes with live rendering (headings, tables, lists, blockquotes, code blocks).
- **Auto-discovery**: Automatically lists Markdown files in the current conversation's `brain/<conversationId>/` directory and `scratch/` folders.
- **Inline Review Comments**: Select text in either the editor or preview pane to attach quoted comments, saved cleanly in a sibling `<file>.comments.json` file without polluting the Markdown source.
- **Direct Save**: `Cmd+S` / `Ctrl+S` writes changes straight back to the local `.md` file.

## Installation

Clone into your Antigravity plugins directory:

```bash
git clone https://github.com/reneenie/antigravity-doc-editor.git ~/.gemini/config/plugins/doc-editor
```

Then enable **Doc Editor** in Antigravity Customizations and open it from the side pane (`sidecar://doc-editor/md_collab/`).
