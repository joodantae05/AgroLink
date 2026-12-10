# Frontend AgroLink

Les pages HTML restent a la racine pour conserver leurs URL. Les ressources et
la logique sont organisees par responsabilite :

```text
frontend/
  assets/
    css/
      styles.css          Imports uniquement, dans l'ordre de la cascade
      base.css            Theme, reset et typographie
      layout.css          Navigation et disposition generale
      components/         Cartes, contenu, alertes et formulaires
      animations.css      Apparition progressive des cartes
      responsive.css      Adaptation mobile et reduction des animations
    js/
      main.js             Point d'entree et orchestration du rafraichissement
      config.js           Configuration API, catalogue et valeurs par defaut
      api/client.js       Appels HTTP et choix du device cible
      core/               Formatage, conversions et stockage local
      domain/             Regles des capteurs, seuils et historique des alertes
      ui/                 Rendu HTML et evenements des pages
        measurement-status.js   Etat du flux et activation des boutons
        measurement-actions.js  Gestion des clics et requetes associees
  tests/app.test.js       Tests des regles et des interactions entre modules
  *.html                  Pages du site
```

Les imports ES sont natifs : aucun bundler ni installation npm n'est necessaire.
Servir les pages en HTTP avec le conteneur Nginx existant, puis ouvrir
`http://localhost:8080`. L'ouverture directe en `file://` ne permet pas de charger
ces modules dans le navigateur.

Depuis la racine du depot :

```sh
node --test frontend/tests
```

Pour ajouter une fonctionnalite, placer les regles sans DOM dans `domain/`, les
requêtes HTTP dans `api/`, et la manipulation des elements dans `ui/`. Les modules
d'interface recoivent une fonction de rafraichissement de `main.js`, ce qui evite
une dependance circulaire vers le point d'entree.

Un fichier regroupe une responsabilite precise. Utiliser 200 a 300 lignes comme
repere de relecture et extraire les responsabilites distinctes quand un module
grossit. Les feuilles CSS specialisees sont chargees par `styles.css`, qui reste
un simple point d'entree ; conserver l'ordre des imports pour respecter la cascade.

Les commentaires decrivent les contrats et les choix qui ne sont pas evidents :
mesure absente, seuils locaux, transitions d'alerte et requetes en cours.
