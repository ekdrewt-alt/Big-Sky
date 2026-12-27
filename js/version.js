/* Version shown in Settings, with its update log. Keep CHANGELOG.md and android/build.ps1 in step. */
'use strict';
const VERSION = '1.05', NEWS = [
  ['1.05', [
    _t('The hour editor now covers the same 24 hours as the forecast, starting with the current hour.', 'L’éditeur d’heures couvre les mêmes 24 heures que les prévisions, à partir de l’heure en cours.'),
    _t('Every measure can be edited: temperature, rain, wind, gusts, humidity, UV, clouds and pressure.', 'Toutes les mesures se modifient : température, pluie, vent, rafales, humidité, UV, nuages et pression.'),
    _t('Arrows move on to the next 24 hours, up to 7 days ahead.', 'Des flèches passent aux 24 heures suivantes, jusqu’à 7 jours.'),
    _t('One row changes all 24 hours at once, and tapping a time shows its sky.', 'Une ligne change les 24 heures d’un coup, et toucher une heure montre son ciel.'),
    _t('Editing a day fills its 24 hours, and day cards follow the hours you edit.', 'Modifier un jour remplit ses 24 heures, et les jours suivent les heures modifiées.'),
    _t('Fixed: the editor now uses °F when you chose °F.', 'Corrigé : l’éditeur utilise les °F si vous les avez choisis.')]],
  ['1.0', [_t('First version: real weather, radar, month view, fictional mode, English and French.', 'Première version : météo réelle, radar, mois, mode fictif, anglais et français.')]]
];
