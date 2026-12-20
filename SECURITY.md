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
| Un éditeur écrit du code dans un bloc HTML/CSS/JS, par exemple pour envoyer une table vers un autre site | **Fork** : bloc désactivé. Il est grisé dans le menu d'ajout et son code ne s'exécute plus, même écrit directement dans la configuration (`renderEmbedOff` dans `src/render/blocks.js`). Test : `tests/embed-off.test.mjs` |
| Un éditeur ajoute un bloc Widget pour écrire dans le document ou lire des tables qui lui sont interdites, via les droits du lecteur | **Fork** : relais en lecture seule (`NESTED_ALLOWED` dans `src/grist/widget-host.js`). Seules la table du bloc et les mouvements de curseur passent ; le reste est refusé (`AP_BLOCKED`). Tests : `tests/widget-host.test.mjs` |
| Fuite de l'IP et des zones consultées vers OpenStreetMap / OpenTopoMap | **Fork** : tuiles de la Géoplateforme IGN |
| Un widget imbriqué servi depuis la même origine (tous les dépôts Pages de l'org partagent `ditp-pilotage.github.io`) lit `window.parent.grist` et contourne le relais, ou lit la page et le stockage d'un autre widget | **Fork** : `allow-same-origin` est retiré pour ces frames, qui tournent en origine opaque (`sandboxFor` dans `src/render/widget.js`) |
| Un éditeur envoie les données d'une table vers un widget externe de son choix | **Fork** : liste blanche `WIDGET_URL_ALLOWLIST` (`src/render/widget.js`) : `https://ditp-pilotage.github.io/grist-widgets/` + les exemples du widget |
| Un éditeur met une adresse `javascript:` dans un lien (bouton, icône, image, tarif, menu, pied de page) ; le code s'exécute avec les droits de la personne qui clique | **Fork** : `el()` (`src/util.js`) ne garde que `http`, `https`, `mailto`, `tel` et les adresses relatives. Tests : `tests/link-urls.test.mjs` |
| Un widget autorisé redirige ou se déplace vers un autre site et garde l'accès à sa table | **Fork** : le widget est placé dans une page intermédiaire dont la politique de sécurité (`frame-src`) n'accepte que son préfixe autorisé (`widgetShell` dans `src/render/widget.js`). Après une redirection, le navigateur ne vérifie plus que le domaine, pas le chemin |
| Un éditeur ajoute un fond de carte qui collecte les IP des lecteurs | **Fork** : liste blanche `TILE_URL_ALLOWLIST` (`src/render/map.js`) : `https://data.geopf.fr/` uniquement |

### Tests dans un vrai navigateur

`npm run build && npm run test:security` attaque le widget construit dans Chrome, avec un faux Grist et
un faux site pirate (tout reste sur la machine). `TEST_BROWSER=<chemin>` choisit un autre navigateur.
Sur chaque PR (`test.yml`), ces tests tournent dans Chrome, Edge et Firefox. Ils couvrent SEC-01 à SEC-07 et le bloc HTML désactivé. Les risques résiduels s'affichent en `limit`, sans
faire échouer, sauf si l'un d'eux disparaît : il faut alors mettre ce document à jour.

Restent à vérifier à la main : le comportement du vrai Grist, dans un document de test à chaque
synchronisation avec `upstream`, et les droits d'un second compte.

### Ce que le fork ne protège pas (risques résiduels)

1. **Les widgets de la liste blanche reçoivent les données de leur table.** Ajouter un préfixe à
   `WIDGET_URL_ALLOWLIST` revient à faire confiance à tout ce qui est servi sous ce préfixe, y compris
   aux scripts qu'il charge depuis un CDN. Rien n'empêche un tel widget d'envoyer sa table vers un autre
   site : la liste blanche est la seule protection.
2. **Les éditeurs du document** contrôlent le design et choisissent quelle table chaque widget imbriqué lit. Dans un
   document sensible, réserver l'édition aux personnes de confiance (règles d'accès Grist sur la
   table `ANUPRESS_Config`).
3. **La chaîne de publication.** Le site GitHub Pages est republié à chaque push sur `main`, et ce
   code s'exécute avec un accès complet dans tous les documents qui l'utilisent. Compromettre le
   dépôt revient à exécuter du code chez tous les utilisateurs. Il faut donc :
   - protéger `main` (PR et revue obligatoires, tests `test.yml` requis) ;
   - activer la 2FA pour les mainteneurs ;
   - relire chaque diff récupéré depuis `upstream`.
4. **Les bibliothèques intégrées** (`vendor/` : ECharts 5.6.0, Leaflet 1.9.4,
   grist-plugin-api…) sont versionnées dans le dépôt, donc figées. Toute mise à jour passe par une
   PR relue.
5. **Les cartes par zones** chargent leur GeoJSON depuis n'importe quelle URL `https://` choisie par un
   éditeur : `TILE_URL_ALLOWLIST` ne s'y applique pas. L'hébergeur voit l'IP des lecteurs, jamais les
   données des tables (la jointure se fait dans le navigateur).
6. **Les images** peuvent venir de n'importe quel site choisi par un éditeur, qui voit alors l'IP des
   lecteurs.

## Signaler une faille

Ouvrir une issue privée (*Security advisory*) sur ce dépôt, ou contacter l'équipe DITP pilotage.

## Modifier les listes blanches

Elles sont dans `WIDGET_URL_ALLOWLIST` (`src/render/widget.js`) et `TILE_URL_ALLOWLIST`
(`src/render/map.js`), testées par `tests/allowlist.test.mjs`. Toujours ajouter un préfixe qui se
termine par `/`, pour qu'un domaine qui lui ressemble ne passe pas.
