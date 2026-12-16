# Writing Guide for SKILL.md

## Contents
- Frontmatter: Description Field
- Body: Keyword Coverage
- Body: Cross-referencing Other Skills

---

## Frontmatter: Description Field

### Full writing guidelines

- Start with "Use when..." or describe capabilities then "Use when..."
- Include specific triggers, symptoms, and contexts
- Write in third person (injected into system prompt)
- Max 1024 characters; aim for under 500 when possible
- ALL "when to use" information belongs HERE — the body loads only after triggering

### Good / bad examples

```yaml
# BAD: Summarizes workflow — Agents may follow this instead of reading skill body
description: Use when executing plans - dispatches subagent per task with code review between tasks

# BAD: Too vague
description: Helps with documents

# GOOD: Only triggering conditions, no workflow
description: Use when executing implementation plans with independent tasks in the current session

# GOOD: Specific triggers with context
description: Extract text and tables from PDF files, fill forms, merge documents. Use when working with PDF files or when the user mentions PDFs, forms, or document extraction.
```

### Describe the problem, not language-specific symptoms

Keep triggers technology-agnostic unless the skill itself is language-specific:

```yaml
# BAD: Technology-specific trigger for a generic pattern
description: Use when tests use setTimeout or sleep and are flaky

# GOOD: Problem-framing, technology-agnostic
description: Use when tests have race conditions, timing dependencies, or pass/fail inconsistently
```

### Naming

Use gerund form (verb + -ing) — e.g., "Processing PDFs", "Testing Code". Name by what you DO or the core insight, not vague labels.

---

## Body: Keyword Coverage

Use words Agents would search for:

- **Error messages**: exact strings Agents might see ("Hook timed out", "ENOTEMPTY")
- **Symptoms**: observable behavior ("flaky", "hanging", "inconsistent")
- **Synonyms**: key terms with alternate names ("timeout/hang/freeze", "cleanup/teardown")
- **Tools**: actual command names, library names, file types

---

## Body: Cross-referencing Other Skills

Use skill name + explicit requirement markers; avoid @-links (they force-load files immediately, burning context budget):

```markdown
# GOOD — skill name with requirement marker
**REQUIRED BACKGROUND:** You MUST understand superpowers:test-driven-development

# BAD — @-links force-load the file before it's needed
See @skills/testing/test-driven-development/SKILL.md
```
