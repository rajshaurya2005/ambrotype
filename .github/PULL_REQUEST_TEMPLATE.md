## Summary

Briefly describe what this pull request changes and why.

## Related Issues

Closes #

## Verification Checklist

- [ ] `ruff check .` and `ruff format --check .` pass with zero errors
- [ ] `python -W error::SyntaxWarning -m compileall -q run.py backend tests` succeeds
- [ ] `pytest -v` passes (including `test_no_comments.py` and `test_repo_hygiene.py`)
- [ ] Frontend JS syntax check passes (`node --input-type=module --check` for all ES modules)
- [ ] All modified `.py` and `.js` modules remain `<= 300` lines with zero code comments
- [ ] No stdout prints added to MCP or crawler modules
