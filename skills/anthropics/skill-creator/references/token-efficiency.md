# Token Efficiency in SKILL.md

Four techniques for reducing context consumption without losing behavioral controllability.

## 1. Move Details to Tool Help

When a script supports multiple flags, reference `--help` instead of documenting flags inline.

```markdown
# BAD: Documents every flag in SKILL.md
analyze_form.py supports --output, --format json|csv, --strict, --no-color, --timeout N

# GOOD: Delegates to --help
analyze_form.py supports multiple output formats and validation options. Run --help for details.
```

## 2. Use Cross-References

Avoid repeating workflow details that already exist in another skill or reference. Reference by name instead.

```markdown
# BAD: 20 lines duplicating another skill's workflow
When dispatching subagents, provide the task description and context...
[20 duplicated lines from another skill]

# GOOD: One-line reference
Always use subagents for isolation. See [dispatching-subagents] skill for the full workflow.
```

## 3. Compress Examples

Minimal examples convey the same pattern with a fraction of the tokens.

```markdown
# BAD: Verbose (~42 words)
Your human partner says: "How did we handle authentication errors in React Router before?"
You reply: I'll search through past conversations for patterns related to React Router and
authentication. [Dispatch subagent with search query: "React Router auth error handling"]

# GOOD: Minimal (~12 words)
Partner: "How did we handle auth errors in React Router?"
You: Searching... [Dispatch subagent → synthesis]
```

## 4. Eliminate Redundancy

- Don't repeat content already in cross-referenced skills or reference files
- Don't explain what is obvious from a command or tool name
- Don't include multiple examples of the same pattern

**Verification:**

```bash
wc -w skills/path/SKILL.md
# Aim for: frequently-loaded skills < 200 words; others < 500 words
```
