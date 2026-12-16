"""Shared bounds for portable saves and automatic recovery."""

# A deck with thousands of printings must fit both persistence formats.
# Two basic lands alone exceed 32 MiB with full bilingual provider metadata.
# Cap decoded JSON separately from the compressed archive budget.
MAX_MANIFEST = 160 * 1024 * 1024
