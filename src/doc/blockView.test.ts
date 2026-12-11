import { describe, expect, it } from 'vitest'
import { extractBlocks } from './blocks'
import { findBlocks } from './fence'
import { composeBlockView, openBlockView } from './blockView'

describe('blockView', () => {
  it('does not duplicate text when a lone fence line is typed inside the block', () => {
    const md = '# T\n\n```mermaid\nflowchart TD\n```\n\ntail\n'
    const [block] = findBlocks(md)
    const view = openBlockView('markdown', md, block)
    const edits = [
      'flowchart TD\n```\n  A --> B',
      'flowchart TD\n```\n  A --> Bx',
      'flowchart TD\n```\n  A --> Bxy'
    ]
    let out = md
    for (const e of edits) out = composeBlockView(view, e)
    expect(out).toBe('# T\n\n```mermaid\nflowchart TD\n```\n  A --> Bxy\n```\n\ntail\n')
    expect(out.match(/A --> B/g)).toHaveLength(1)
  })

  it('round-trips blockquote-nested fences', () => {
    const md = 'x\n\n> ```mermaid\n> flowchart TD\n>   A --> B\n> ```\n\nend\n'
    const [block] = findBlocks(md)
    expect(block.prefix).toBe('> ')
    const view = openBlockView('markdown', md, block)
    expect(composeBlockView(view, block.content)).toBe(md)
    expect(composeBlockView(view, 'flowchart TD\n\n  A --> C\n')).toBe(
      'x\n\n> ```mermaid\n> flowchart TD\n>\n>   A --> C\n>\n> ```\n\nend\n'
    )
  })

  it('round-trips list-nested fences', () => {
    const md = '- item\n\n  ```mermaid\n  flowchart TD\n    A --> B\n  ```\n\nend\n'
    const [block] = findBlocks(md)
    expect(block.prefix).toBe('  ')
    const view = openBlockView('markdown', md, block)
    expect(composeBlockView(view, block.content)).toBe(md)
    expect(composeBlockView(view, 'flowchart TD\n  A --> Z')).toBe(
      '- item\n\n  ```mermaid\n  flowchart TD\n    A --> Z\n  ```\n\nend\n'
    )
  })

  it('keeps .puml text around the block when an @end line is typed inside it', () => {
    const puml = "' header\r\n@startuml\r\nA -> B\r\n@enduml\r\n\r\n@startuml\r\nC -> D\r\n@enduml\r\n"
    const [first] = extractBlocks('plantuml', puml)
    const view = openBlockView('plantuml', puml, first)
    expect(composeBlockView(view, first.content)).toBe(puml)
    expect(composeBlockView(view, '@startuml\n@enduml\nA -> B\n@enduml')).toBe(
      "' header\r\n@startuml\r\n@enduml\r\nA -> B\r\n@enduml\r\n\r\n@startuml\r\nC -> D\r\n@enduml\r\n"
    )
  })

  it('writes a whole .mmd file with its own line breaks', () => {
    const mmd = 'graph TD\r\n  A --> B\r\n'
    const [block] = extractBlocks('mermaid', mmd)
    expect(block.content).toBe('graph TD\n  A --> B\n')
    expect(composeBlockView(openBlockView('mermaid', mmd, block), 'graph LR\n')).toBe('graph LR\r\n')
  })
})
