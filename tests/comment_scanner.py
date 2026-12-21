from __future__ import annotations

from html.parser import HTMLParser

REGEX_PRECEDING_CHARS = frozenset("([,{;:!=?&|+-*%^~<>")
REGEX_PRECEDING_KEYWORDS = frozenset(
    {
        "return",
        "throw",
        "case",
        "in",
        "of",
        "typeof",
        "void",
        "delete",
        "yield",
        "await",
        "else",
        "do",
        "new",
    }
)


def scan_css_comments(source: str) -> list[int]:
    lines: list[int] = []
    i = 0
    n = len(source)
    line = 1
    in_quote: str | None = None
    while i < n:
        ch = source[i]
        if ch == "\n":
            line += 1
            i += 1
            continue
        if in_quote is not None:
            if ch == "\\" and i + 1 < n:
                if source[i + 1] == "\n":
                    line += 1
                i += 2
                continue
            if ch == in_quote:
                in_quote = None
            i += 1
            continue
        if ch in ("'", '"'):
            in_quote = ch
            i += 1
            continue
        if ch == "/" and i + 1 < n and source[i + 1] == "*":
            lines.append(line)
            i += 2
            continue
        i += 1
    return lines


def scan_js_comments(source: str) -> list[int]:
    lines: list[int] = []
    i = 0
    n = len(source)
    line = 1
    template_expr_depths: list[int] = []
    in_template = False
    last_kind = "op"
    last_word = ""

    def can_start_regex() -> bool:
        if last_kind == "op":
            return True
        return last_kind == "ident" and last_word in REGEX_PRECEDING_KEYWORDS

    while i < n:
        ch = source[i]

        if in_template:
            if ch == "\n":
                line += 1
                i += 1
                continue
            if ch == "\\" and i + 1 < n:
                if source[i + 1] == "\n":
                    line += 1
                i += 2
                continue
            if ch == "`":
                in_template = False
                last_kind = "value"
                last_word = ""
                i += 1
                continue
            if ch == "$" and i + 1 < n and source[i + 1] == "{":
                template_expr_depths.append(1)
                in_template = False
                last_kind = "op"
                last_word = ""
                i += 2
                continue
            i += 1
            continue

        if ch == "\n":
            line += 1
            i += 1
            continue
        if ch.isspace():
            i += 1
            continue

        if ch in ("'", '"'):
            quote = ch
            i += 1
            while i < n:
                c = source[i]
                if c == "\n":
                    line += 1
                    i += 1
                    continue
                if c == "\\" and i + 1 < n:
                    if source[i + 1] == "\n":
                        line += 1
                    i += 2
                    continue
                if c == quote:
                    i += 1
                    break
                i += 1
            last_kind = "value"
            last_word = ""
            continue

        if ch == "`":
            in_template = True
            i += 1
            continue

        if ch == "/" and i + 1 < n and source[i + 1] == "/":
            lines.append(line)
            while i < n and source[i] != "\n":
                i += 1
            continue

        if ch == "/" and i + 1 < n and source[i + 1] == "*":
            lines.append(line)
            i += 2
            while i + 1 < n and not (source[i] == "*" and source[i + 1] == "/"):
                if source[i] == "\n":
                    line += 1
                i += 1
            i = min(n, i + 2)
            continue

        if ch == "/" and can_start_regex():
            i += 1
            in_class = False
            while i < n:
                c = source[i]
                if c == "\n":
                    line += 1
                    i += 1
                    break
                if c == "\\" and i + 1 < n:
                    i += 2
                    continue
                if c == "[":
                    in_class = True
                    i += 1
                    continue
                if c == "]" and in_class:
                    in_class = False
                    i += 1
                    continue
                if c == "/" and not in_class:
                    i += 1
                    while i < n and source[i].isalpha():
                        i += 1
                    break
                i += 1
            last_kind = "value"
            last_word = ""
            continue

        if ch == "{" and template_expr_depths:
            template_expr_depths[-1] += 1
            last_kind = "op"
            last_word = ""
            i += 1
            continue

        if ch == "}" and template_expr_depths:
            template_expr_depths[-1] -= 1
            if template_expr_depths[-1] == 0:
                template_expr_depths.pop()
                in_template = True
            last_kind = "op"
            last_word = ""
            i += 1
            continue

        if ch.isalpha() or ch in ("_", "$"):
            start = i
            i += 1
            while i < n and (source[i].isalnum() or source[i] in ("_", "$")):
                i += 1
            last_kind = "ident"
            last_word = source[start:i]
            continue

        if ch.isdigit():
            while i < n and (source[i].isalnum() or source[i] in (".", "_")):
                i += 1
            last_kind = "value"
            last_word = ""
            continue

        last_kind = "op" if ch in REGEX_PRECEDING_CHARS else "value"
        last_word = ""
        i += 1

    return lines


class MarkupCommentFinder(HTMLParser):
    def __init__(self) -> None:
        super().__init__()
        self.comment_lines: list[int] = []

    def handle_comment(self, data: str) -> None:
        self.comment_lines.append(self.getpos()[0])
