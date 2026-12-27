# Code tiers

Copié sans modification, pour que l'appli marche hors connexion.

| Fichier | Origine | Licence |
|---|---|---|
| `stockfish/stockfish-19-lite-single.*` | npm `stockfish` 19.0.2, sources : https://github.com/nmrugg/stockfish.js/tree/v19.0.2 | GPL v3 (`stockfish/COPYING.txt`) |
| `chess.js` | npm `chess.js` 1.4.0, sources : https://github.com/jhlywa/chess.js | BSD 2 clauses (`chess.LICENSE.txt`) |

Stockfish tourne dans un Worker séparé et ne communique avec l'appli que par le protocole texte UCI. Le reste du dépôt
est sous licence MIT.
