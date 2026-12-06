"""python_syntax.py — syntaxsamenvatting van Python-bestanden voor de repo modeller.

Leest bestanden met `ast.parse` en schrijft per bestand een samenvatting als JSON. Er wordt
NIETS uit de repo geïmporteerd of uitgevoerd: `ast.parse` ontleedt alleen tekst. Alleen de
standaardbibliotheek; aanroepen met `python -I` (geen omgeving, geen map van het script op het pad).

  python -I -X utf8 python_syntax.py <wortel>      (stdin: JSON-lijst van relatieve paden)

De samenvatting is taalonafhankelijk bedoeld: klassen (basisklassen, attributen, methoden),
functies, imports en toekenningen op moduleniveau. Een lezer voor een andere taal (bv. via
tree-sitter) kan dezelfde vorm leveren; de herkenners werken op deze vorm, niet op de taal.
"""
import ast
import json
import os
import sys

MAX = 160  # langere broncode in een waarde kappen we af


def naam(n):
    """Een naam met punten (`models.Model`), of None als het geen naam is."""
    if isinstance(n, ast.Name):
        return n.id
    if isinstance(n, ast.Attribute):
        basis = naam(n.value)
        return f"{basis}.{n.attr}" if basis else None
    return None


def waarde(n, diepte=0):
    """Een waarde als gegevens: constante, verwijzing, aanroep, lijst of woordenboek."""
    if n is None:
        return None
    if isinstance(n, ast.Constant):
        return n.value if isinstance(n.value, (str, int, float, bool, type(None))) else {"src": repr(n.value)[:MAX]}
    if diepte > 6:
        return {"src": ast.unparse(n)[:MAX]}
    if isinstance(n, (ast.Name, ast.Attribute)):
        v = naam(n)
        return {"ref": v} if v else {"src": ast.unparse(n)[:MAX]}
    if isinstance(n, (ast.List, ast.Tuple, ast.Set)):
        return [waarde(e, diepte + 1) for e in n.elts]
    if isinstance(n, ast.Dict):
        return {"dict": [[waarde(k, diepte + 1), waarde(v, diepte + 1)] for k, v in zip(n.keys, n.values)]}
    if isinstance(n, ast.Call):
        f = naam(n.func)
        if f in ("_", "gettext", "gettext_lazy", "ugettext_lazy") and n.args:  # vertaalde tekst: de tekst zelf
            return waarde(n.args[0], diepte + 1)
        return {
            "call": f or ast.unparse(n.func)[:MAX],
            "args": [waarde(a, diepte + 1) for a in n.args],
            "kwargs": {k.arg: waarde(k.value, diepte + 1) for k in n.keywords if k.arg},
            "regel": n.lineno,
        }
    if isinstance(n, ast.JoinedStr):  # f-string: de vaste delen, met {} waar iets wordt ingevuld
        return {"fstring": "".join(v.value if isinstance(v, ast.Constant) else "{" + (naam(getattr(v, "value", None)) or "") + "}" for v in n.values)}
    if isinstance(n, ast.BinOp) and isinstance(n.op, ast.Add):
        return {"plus": [waarde(n.left, diepte + 1), waarde(n.right, diepte + 1)]}
    return {"src": ast.unparse(n)[:MAX]}


def aanroepen(n):
    """De namen van alles wat binnen een functie wordt aangeroepen, met de regel."""
    uit = []
    for k in ast.walk(n):
        if isinstance(k, ast.Call):
            f = naam(k.func)
            if f:
                uit.append([f, k.lineno])
    return uit


def gooit(n):
    return sorted({naam(k.exc.func if isinstance(k.exc, ast.Call) else k.exc) or "?" for k in ast.walk(n) if isinstance(k, ast.Raise) and k.exc is not None})


def functie(n):
    return {
        "naam": n.name, "regel": n.lineno, "eind": n.end_lineno,
        "decorators": [ast.unparse(d)[:MAX] for d in n.decorator_list],
        "argumenten": [a.arg for a in n.args.args],
        "aanroepen": aanroepen(n), "gooit": gooit(n),
        "doc": (ast.get_docstring(n) or "")[:400],
    }


def doel(t):
    """De naam links van `=`; ook `X["sleutel"] = …` (instellingen worden vaak zo aangevuld)."""
    if isinstance(t, ast.Subscript) and isinstance(t.slice, ast.Constant) and naam(t.value):
        return f"{naam(t.value)}[{t.slice.value}]"
    return naam(t)


def toekenningen(body):
    """Toekenningen in een blok: naam → waarde (en `+=` als aanvulling)."""
    uit = []
    for s in body:
        if isinstance(s, ast.Assign):
            for t in s.targets:
                d = doel(t)
                if d:
                    uit.append({"naam": d, "regel": s.lineno, "waarde": waarde(s.value)})
        elif isinstance(s, ast.AnnAssign) and s.value is not None and naam(s.target):
            uit.append({"naam": naam(s.target), "regel": s.lineno, "waarde": waarde(s.value)})
        elif isinstance(s, ast.AugAssign) and naam(s.target):
            uit.append({"naam": naam(s.target), "regel": s.lineno, "waarde": waarde(s.value), "aanvulling": True})
    return uit


def klasse(n):
    return {
        "naam": n.name, "regel": n.lineno, "eind": n.end_lineno,
        "basis": [naam(b) or ast.unparse(b)[:MAX] for b in n.bases],
        "decorators": [ast.unparse(d)[:MAX] for d in n.decorator_list],
        "attributen": toekenningen(n.body),
        "methoden": [functie(s) for s in n.body if isinstance(s, (ast.FunctionDef, ast.AsyncFunctionDef))],
        "binnen": [klasse(s) for s in n.body if isinstance(s, ast.ClassDef)],
        "doc": (ast.get_docstring(n) or "")[:400],
    }


def bestand(tekst):
    boom = ast.parse(tekst)
    imports, aanroep = [], []
    for s in ast.walk(boom):
        if isinstance(s, ast.Import):
            imports += [{"module": a.name, "als": a.asname or a.name.split(".")[0], "naam": None, "niveau": 0, "regel": s.lineno} for a in s.names]
        elif isinstance(s, ast.ImportFrom):
            imports += [{"module": s.module or "", "als": a.asname or a.name, "naam": a.name, "niveau": s.level, "regel": s.lineno} for a in s.names]
    for s in boom.body:  # aanroepen op moduleniveau (router.register(...), admin.site.register(...))
        if isinstance(s, ast.Expr) and isinstance(s.value, ast.Call):
            aanroep.append(waarde(s.value))
    return {
        "imports": imports,
        "klassen": [klasse(s) for s in boom.body if isinstance(s, ast.ClassDef)],
        "functies": [functie(s) for s in boom.body if isinstance(s, (ast.FunctionDef, ast.AsyncFunctionDef))],
        "toekenningen": toekenningen(boom.body),
        "aanroepen": aanroep,
        "regels": tekst.count("\n") + 1,
        "doc": (ast.get_docstring(boom) or "")[:400],
    }


def main():
    wortel = os.path.realpath(sys.argv[1])
    uit = {}
    for rel in json.load(sys.stdin):
        pad = os.path.realpath(os.path.join(wortel, rel))
        if not pad.startswith(wortel + os.sep) or os.path.islink(os.path.join(wortel, rel)):
            continue
        try:
            with open(pad, encoding="utf-8") as f:
                uit[rel] = bestand(f.read())
        except (SyntaxError, UnicodeDecodeError, OSError, RecursionError) as e:
            uit[rel] = {"fout": f"{type(e).__name__}: {str(e)[:200]}"}
    json.dump(uit, sys.stdout)


if __name__ == "__main__":
    main()
