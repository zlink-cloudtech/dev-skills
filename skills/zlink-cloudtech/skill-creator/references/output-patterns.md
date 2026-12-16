# Output Patterns

Use these patterns when skills need to produce consistent, high-quality output.

## Template Pattern

Provide templates for output format. Match the level of strictness to your needs.

**For strict requirements (like API responses or data formats):**

```markdown
## Report structure

ALWAYS use this exact template structure:

# [Analysis Title]

## Executive summary
[One-paragraph overview of key findings]

## Key findings
- Finding 1 with supporting data
- Finding 2 with supporting data
- Finding 3 with supporting data

## Recommendations
1. Specific actionable recommendation
2. Specific actionable recommendation
```

**For flexible guidance (when adaptation is useful):**

```markdown
## Report structure

Here is a sensible default format, but use your best judgment:

# [Analysis Title]

## Executive summary
[Overview]

## Key findings
[Adapt sections based on what you discover]

## Recommendations
[Tailor to the specific context]

Adjust sections as needed for the specific analysis type.
```

## Template-First Pattern

When output has a highly fixed structure with only a few variable parts, extract it into an `assets/` template file instead of describing the format in SKILL.md prose. Agents copies the template and fills in the blanks — no need to regenerate the structure from instructions each time.

**Example — Helm values template:**

Store `assets/values.template.yaml`:

```yaml
replicaCount: {{REPLICA_COUNT}}
image:
  repository: {{IMAGE_REPO}}
  tag: {{IMAGE_TAG}}
service:
  type: ClusterIP
  port: 3000
resources:
  limits:
    cpu: 500m
    memory: 256Mi
```

Then in SKILL.md:

```markdown
## Generate values.yaml

Copy `assets/values.template.yaml` to the target directory and replace the
`{{...}}` placeholders with actual values from the user's configuration.
```

**When to extract a template:**

- Across multiple invocations, the majority of the output structure and text stays the same
- Only a few clearly-defined fields change between uses
- The output format is strict and deviations would be errors

**Template vs. Template Pattern (above):**
The Template Pattern earlier in this file describes how to guide *output formatting* via Markdown instructions in SKILL.md. Template-First goes further — it moves the actual content into a reusable file in `assets/`, eliminating the need for Agents to reconstruct the structure from text instructions.

## Examples Pattern

For skills where output quality depends on seeing examples, provide input/output pairs:

```markdown
## Commit message format

Generate commit messages following these examples:

**Example 1:**
Input: Added user authentication with JWT tokens
Output:
```
feat(auth): implement JWT-based authentication

Add login endpoint and token validation middleware
```

**Example 2:**
Input: Fixed bug where dates displayed incorrectly in reports
Output:
```
fix(reports): correct date formatting in timezone conversion

Use UTC timestamps consistently across report generation
```

Follow this style: type(scope): brief description, then detailed explanation.
```

Examples help Claude understand the desired style and level of detail more clearly than descriptions alone.

## Flowchart Usage

Use flowcharts **only for:**
- Non-obvious decision points where the wrong path causes a real problem
- Process loops where an agent might stop too early

**Never use flowcharts for:**
- Reference material → use tables or lists
- Linear instructions → use numbered lists
- Any sequence where every node has exactly one outgoing edge

**Good flowchart** (non-obvious routing decision):

```dot
digraph deploy_target {
  "Has kubeconfig?" [shape=diamond];
  "Use kind-local.md" [shape=box];
  "Use eks-staging.md" [shape=box];
  "Has kubeconfig?" -> "Use kind-local.md" [label="yes"];
  "Has kubeconfig?" -> "Use eks-staging.md" [label="no"];
}
```

**Tip:** A flowchart earns its place only when an agent got the decision wrong in baseline testing without it. If the agent navigated correctly without it, the flowchart adds complexity without benefit.

