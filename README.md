# DiagramPad for Orca

[한국어](README.ko.md)

DiagramPad is an Orca custom-editor plugin for writing diagrams as text. It opens diagram files, and the diagram blocks inside Markdown files, with a code editor next to a live preview.

## Supported diagrams

| Diagram | Files | Markdown fence | Syntax reference |
|---|---|---|---|
| Mermaid | `.mmd`, `.mermaid` | `mermaid` | [Mermaid documentation](https://mermaid.js.org/intro/) |
| PlantUML | `.puml`, `.plantuml`, `.pu`, `.iuml`, `.wsd` | `plantuml`, `puml` | [PlantUML documentation](https://plantuml.com/) |
| C&C view diagram | `.cnc` | `cnc` | [docs/DSL.md](docs/DSL.md) |

### C&C view diagram

A component-and-connector (C&C) view comes from *Documenting Software Architectures: Views and Beyond* by Paul Clements et al. It shows the elements a system has at runtime. **Components** are the main units of computation and data stores, such as processes, services, clients, servers and databases. **Connectors** are the pathways between them, such as calls, protocols, pipes and shared-data access.

Architects use C&C views to explain how a system works while it runs: which parts exist, how they talk to each other, and where data flows. A C&C view is also the basis for reasoning about runtime qualities such as performance, availability, reliability and security.

DiagramPad describes C&C views in a small text DSL and lays them out automatically with ELK. The grammar is in [docs/DSL.md](docs/DSL.md) (written in Korean).

## Features

- A CodeMirror editor with syntax highlighting and find/replace.
- A live preview with zoom and pan. Render errors show in a banner.
- Export to SVG or PNG files.
- In Markdown and multi-block `.puml` files, a block picker for choosing which diagram to edit.
- Side-by-side, stacked or single-pane layout, chosen in the plugin settings.
- Follows Orca's light and dark themes. Diagrams are drawn in the current theme; exports are always light.
- Every asset is bundled, so the plugin works offline and makes no network requests.

DiagramPad is the default editor for `.mmd`, `.puml` and `.cnc` files. For `.md` files it is an option: pick **DiagramPad** from Orca's "Open with" choices.

## Install

```sh
orca plugin install byron1st/diagrampad-orca-plugin
```

Orca asks you to approve the plugin the first time. Re-run the command it prints, with `--approve <fingerprint>`. The plugin only asks for access to its own settings.

## Development

You need Node 26 and pnpm.

```sh
pnpm install
pnpm dev            # editor in a browser with an in-memory host, no Orca needed
pnpm check          # format, lint and typecheck
pnpm test           # unit and component tests
pnpm build          # build editor/ and check plugin size limits
```

To run your working copy inside Orca:

```sh
pnpm build
orca plugin dev load .              # load as a development plugin (local.diagrampad)
orca plugin logs local.diagrampad   # view logs
orca plugin dev unload .            # remove it again
```

Orca reloads the dev plugin whenever `editor/` changes, so re-run `pnpm build` after editing the source.

See [AGENTS.md](AGENTS.md) for the architecture and conventions, and [docs/SPEC.md](docs/SPEC.md) for the requirements (in Korean).

## Acknowledgements

DiagramPad was inspired by [mermaid-studio-orca](https://github.com/dungnt95/mermaid-studio-orca) by dungnt95. Parts of its UI and Orca integration are borrowed from that project. [docs/VENDORED.md](docs/VENDORED.md) lists exactly which files were copied. If you work with Mermaid in Orca, give mermaid-studio a try. It's a great project, and it does things DiagramPad doesn't, such as visual canvas editing.

## License

[MIT](LICENSE). Third-party licenses are listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
