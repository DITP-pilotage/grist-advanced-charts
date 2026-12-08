# Sécurité — fork DITP

## Modèle de menace

Le widget tourne dans un document Grist avec l'accès **complet** (`accessLevel: "full"`). Il en a
besoin : il crée et écrit la table `ANUPRESS_Config` (le design), installe les tables des modèles,
et certains blocs écrivent dans les données (Calendrier, éditeur de données). Tout code exécuté dans
le widget agit donc avec **les droits de la personne qui consulte la page**.

### Ce que le fork protège

| Risque | Protection |
|---|---|
| Un éditeur du document écrit du HTML malveillant dans un bloc Texte | Nettoyage à l'affichage (`src/security/sanitize.js`, upstream) |
| Un éditeur ajoute un bloc HTML/CSS/JS **sans** accès Grist | iframe `sandbox="allow-scripts"` sans `allow-same-origin` : aucun accès au document (upstream) |
| Un éditeur ajoute un bloc Widget, ou un bloc HTML/CSS/JS **avec** accès Grist, pour écrire dans le document ou lire des tables qui lui sont interdites, via les droits du lecteur | **Fork** : relais en lecture seule (`NESTED_ALLOWED` dans `src/grist/widget-host.js`). Seules la table du bloc et les mouvements de curseur passent ; le reste est refusé (`AP_BLOCKED`). Tests : `tests/widget-host.test.mjs` |
| Fuite de l'IP et des zones consultées vers OpenStreetMap / OpenTopoMap | **Fork** : tuiles de la Géoplateforme IGN |

### Ce que le fork ne protège pas (risques résiduels)

1. **Un widget imbriqué chargé depuis une URL reçoit les données de sa table.** L'éditeur qui
   choisit l'URL choisit à qui ces données sont envoyées. Ne mettre que des URLs de confiance.
2. **Un fond de carte personnalisé** (URL de tuiles saisie par un éditeur) voit l'IP des lecteurs
   et les zones consultées.
3. **Les éditeurs du document** contrôlent le design, donc les deux points ci-dessus. Dans un
   document sensible, réserver l'édition aux personnes de confiance (règles d'accès Grist sur la
   table `ANUPRESS_Config`).
4. **La chaîne de publication.** Le site GitHub Pages est republié à chaque push sur `main`, et ce
   code s'exécute avec un accès complet dans tous les documents qui l'utilisent. Compromettre le
   dépôt revient à exécuter du code chez tous les utilisateurs. Il faut donc :
   - protéger `main` (PR et revue obligatoires, tests `test.yml` requis) ;
   - activer la 2FA pour les mainteneurs ;
   - relire chaque diff récupéré depuis `upstream`.
5. **Les bibliothèques intégrées** (`vendor/` : ECharts 5.6.0, Leaflet 1.9.4,
   grist-plugin-api…) sont versionnées dans le dépôt, donc figées. Toute mise à jour passe par une
   PR relue.

## Signaler une faille

Ouvrir une issue privée (*Security advisory*) sur ce dépôt, ou contacter l'équipe DITP pilotage.
