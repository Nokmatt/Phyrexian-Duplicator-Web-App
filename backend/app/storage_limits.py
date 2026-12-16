"""Shared bounds for portable saves and automatic recovery."""

# A deck with thousands of printings must fit both persistence formats.
MAX_MANIFEST = 32 * 1024 * 1024
