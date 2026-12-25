# Racord

Éditeur vidéo qui tourne entièrement dans le navigateur, en un seul fichier HTML. Les vidéos restent sur l'appareil, rien n'est envoyé en ligne.

**Ouvrir l'éditeur : https://frayseur.github.io/Racord/**

![Aperçu de l'éditeur](apercu.png)

## Fonctions

- Timeline multipiste : couper, déplacer, rogner, dupliquer, annuler, repères, aimant
- Textes animés, 12 transitions, ambiances de couleur, fond vert, vitesse, arrêt sur image
- Volume, fondus, son détachable, voix off
- Formats 16:9, 9:16, 1:1, 4:5, 21:9
- Export MP4, WebM, WAV et PNG
- Sauvegarde automatique dans le navigateur et fichier projet `.racord`

Chrome ou Edge récent conseillé.

## Modifier le code

Les sources sont dans `src/`. `index.html` est généré :

```sh
npm install
npm run build
```

## Composants tiers

[Mediabunny](https://mediabunny.dev) et son encodeur AAC (MPL-2.0), icônes [Lucide](https://lucide.dev) (ISC), polices Archivo, Anton, Bebas Neue, DM Serif Display, Cinzel, Caveat et Courier Prime (OFL).
