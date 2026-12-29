#!/usr/bin/env python3
"""Fabrique la tâche Azure (Logic App « stats-portfolio ») qui envoie chaque matin à 8 h (Tokyo) les visites de la veille.

  python3 email_quotidien.py ADRESSE EXPEDITEUR HOTE_ACS ID_WORKSPACE [--tout] > tache.json
  --tout : toutes les visites depuis le début (pour un email de test)
"""
import json, sys

dest, expediteur, hote, workspace = sys.argv[1:5]
tout = '--tout' in sys.argv

periode = ("let fin = now(); let deb = datetime(2026-12-29); let titre = 'depuis le début du comptage';" if tout else
           "let fin = startofday(now() + 9h) - 9h; let deb = fin - 1d; let titre = strcat('du ', format_datetime(deb + 9h, 'dd/MM/yyyy'));")

def tableau(nom, source, cle, compte):
    return f"""
let {nom} = toscalar({source} | extend k = {cle} | where isnotempty(k) | summarize n = {compte} by k | top 10 by n desc
  | extend l = strcat('<tr><td style="padding:3px 20px 3px 0">', e(k), '</td><td><b>', n, '</b></td></tr>') | summarize strcat_array(make_list(l), ''));"""

# Origine, langue… viennent du navigateur des visiteurs : tout est échappé (fonction e) avant d'entrer dans l'email
kql = (periode + """
let e = (s: string) { replace_string(replace_string(replace_string(substring(s, 0, 120), '&', '&amp;'), '<', '&lt;'), '>', '&gt;') };
let vues = materialize(AppPageViews | where TimeGenerated >= deb and TimeGenerated < fin
  | where TESTS ClientBrowser !has 'bot' and ClientBrowser !has 'Headless');
let clics = materialize(AppEvents | where TimeGenerated >= deb and TimeGenerated < fin and Name == 'clic');
let visites = materialize(vues | order by TimeGenerated asc
  | summarize debut = min(TimeGenerated), pays = take_any(ClientCountryOrRegion), ville = take_any(ClientCity), o = max(tostring(Properties.origine)),
      s = max(tostring(Properties.source)), appareil = take_any(tostring(Properties.appareil)), langue = take_any(tostring(Properties.navigateur)), pages = make_list(Name, 20) by SessionId
  | extend origine = case(isnotempty(s), s, isnotempty(o), o, 'accès direct ou inconnu'));
let nv = toscalar(visites | count); let np = toscalar(vues | count);""" + \
    tableau('tpays', 'visites', 'pays', 'count()') + tableau('torig', 'visites', 'origine', 'count()') + \
    tableau('tpages', 'vues', 'Name', 'count()') + tableau('tclics', 'clics', 'tostring(Properties.lien)', 'count()') + """
let detail = toscalar(visites | top 30 by debut desc
  | extend l = strcat('<li style="margin-bottom:8px">', format_datetime(debut + 9h, 'dd/MM HH:mm'), ' · ', e(ville), iff(isempty(ville), '', ', '), e(pays), ' · ', e(appareil), ' · ', e(langue),
      '<br>vient de : ', e(origine), '<br>pages : ', e(strcat_array(pages, ' → ')), '</li>') | summarize strcat_array(make_list(l), ''));
let bloc = (t: string, c: string) { iff(isempty(c), '', strcat('<h3 style="margin:22px 0 6px;font-size:16px">', t, '</h3>', c)) };
let tab = (t: string, c: string) { bloc(t, iff(isempty(c), '', strcat('<table style="border-collapse:collapse">', c, '</table>'))) };
print sujet = strcat('Portfolio : ', nv, iff(nv > 1, ' visites ', ' visite '), titre),
  html = strcat('<div style="font-family:sans-serif;font-size:15px;line-height:1.5;color:#222;max-width:600px"><p><b>', nv, iff(nv > 1, ' visites', ' visite'), '</b> et ', np, iff(np > 1, ' pages vues ', ' page vue '), titre, '.</p>',
    iff(nv == 0, '<p>Personne cette fois-ci.</p>', ''),
    tab('Pays', tpays), tab('Origine', torig), tab('Pages vues', tpages), tab('Liens cliqués', tclics), bloc('Les visites, heure de Tokyo', iff(isempty(detail), '', strcat('<ul style="padding-left:18px">', detail, '</ul>'))),
    '<p style="color:#777;font-size:13px;margin-top:24px">La ville est approximative. Pour ne pas compter tes visites : https://simondepussay.com/?moi=1</p></div>')
""")

kql = kql.replace('TESTS ', '' if tout else "tostring(Properties.source) != 'test-claude' and ")

def http(uri, audience, corps, apres):
    return {'type': 'Http', 'runAfter': apres, 'inputs': {
        'method': 'POST', 'uri': uri, 'headers': {'Content-Type': 'application/json'}, 'body': corps,
        'authentication': {'type': 'ManagedServiceIdentity', 'audience': audience}}}

ligne = "body('Lire_les_visites')['tables'][0]['rows'][0]"
print(json.dumps({'location': 'eastasia', 'identity': {'type': 'SystemAssigned'}, 'properties': {'state': 'Enabled', 'definition': {
    '$schema': 'https://schema.management.azure.com/providers/Microsoft.Logic/schemas/2016-06-01/workflowdefinition.json#',
    'contentVersion': '1.0.0.0',
    'triggers': {'Chaque_matin': {'type': 'Recurrence', 'recurrence': {
        'frequency': 'Day', 'interval': 1, 'timeZone': 'Tokyo Standard Time', 'schedule': {'hours': ['8'], 'minutes': [0]}}}},
    'actions': {
        'Lire_les_visites': http(f'https://api.loganalytics.io/v1/workspaces/{workspace}/query', 'https://api.loganalytics.io', {'query': kql}, {}),
        'Envoyer_email': http(f'https://{hote}/emails:send?api-version=2023-03-31', 'https://communication.azure.com', {
            'senderAddress': expediteur, 'recipients': {'to': [{'address': dest}]},
            'content': {'subject': f'@{{{ligne}[0]}}', 'html': f'@{{{ligne}[1]}}'}}, {'Lire_les_visites': ['Succeeded']}),
    }}}}))
