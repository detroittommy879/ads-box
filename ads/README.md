# ads-box

A self-hosted, file-based rotating-ad network with an admin UI and a preview
store for selling ad space to AI tools and indie software projects.

This folder is **mounted from the host** into the container, so the ad files
on disk are the same ads the embed widget rotates through on every site that
embeds it.

Each ad is one numbered Markdown file. The number at the start of the
filename controls the default order. Adding `enabled = false` to the
optional TOML front-matter hides an ad without deleting it.

Example ad file:

```md
---
enabled = true
order = 7
title = "My New Ad"
---

## My New Ad

Short description.

[Visit Website](https://example.com)
```

You can also create ads through the admin UI at `/admin`, or by submitting
an order through the preview store at `/`. New ads land in this folder as
new `.md` files prefixed with the next available number.
