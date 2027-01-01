"""Demande un deck Moxfield à l'application Python de la personne, et rend la réponse telle quelle.

Lancé par l'aide locale : moxfield.py <dossier de l'application> <identifiant du deck>.
Une seule demande, faite par l'application elle-même et sous son propre nom.
Sortie : une ligne JSON {"status": ..., "body": ...}.
"""

import contextlib
import json
import sys


def main() -> None:
    folder, deck = sys.argv[1:3]
    sys.path.insert(0, folder)
    import gatherer
    import requests

    answers = []
    session = requests.Session()
    session.headers.update(gatherer.HEADERS)
    session.hooks["response"].append(lambda response, *_, **__: answers.append(response))
    # L'application écrit son journal sur la sortie, réservée ici à la réponse.
    with contextlib.redirect_stdout(sys.stderr), contextlib.suppress(Exception):
        gatherer.parse_moxfield(f"https://moxfield.com/decks/{deck}", session)
    status = answers[-1].status_code if answers else 0
    body = answers[-1].json() if status == 200 else None
    json.dump({"status": status, "body": body}, sys.stdout)


main()
