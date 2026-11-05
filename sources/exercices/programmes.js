// Programmes corrigés des exercices LOGO! (logigramme) et Zelio (échelle à contacts), dessinés par schemas.js.
// logo : [id, type, entrées, note] — zelio : [numéro, éléments, note] (voir schemas.js). Clé = identifiant de l'exercice sans le préfixe « logo- » / « zelio- ».
(function (global) {
  'use strict';
  const RFRONT = 'Relais de passage\ndéclenché par front', RMEM = 'Retard à\nl’enclenchement\nmémorisé';
  const RETARD = 'Retard à\nl’enclenchement', CLIGN = 'Générateur\nd’impulsions\nasynchrone';
  const moteur = {
    logo: [['N1', 'NOT', ['I3']], ['B1', 'RS', { S: 'I1', R: 'N1' }], ['Q1', 'out', ['B1']], ['Q3', 'out', ['B1']]],
    zelio: [['001', [[['I1'], ['Q1']], 'I3', '(Q1)']], ['002', ['Q1', '(Q3)']]]
  };
  global.PROGRAMMES = {
    'eclairage': { logo: [['Q8', 'out', ['I12']]], zelio: [['001', ['IC', '(Q8)']]] },
    'telerupteur': { logo: [['B1', 'Relais à\nimpulsion', { Trg: 'I12' }], ['Q8', 'out', ['B1']]], zelio: [['001', ['IC', '(Q8)'], 'Q8 : bobine de type « Actif sur front (Télérupteur) »']] },
    'marche-arret': moteur,
    'securites': {
      logo: [['A1', 'AND', ['I3', 'I4', 'I5']], ['N1', 'NOT', ['A1']], ['B1', 'RS', { S: 'I1', R: 'N1' }], ['N2', 'NOT', ['I5']], ['Q1', 'out', ['B1']], ['Q3', 'out', ['B1']], ['Q4', 'out', ['N2']]],
      zelio: [['001', [[['I1'], ['Q1']], 'I3', 'I4', 'I5', '(Q1)']], ['002', ['/I5', '(Q4)']], ['003', ['Q1', '(Q3)']]]
    },
    'minuterie': {
      logo: [['B1', 'Interrupteur\nd’escalier', { Trg: 'I12' }, 'T = 30 s'], ['Q8', 'out', ['B1']]],
      zelio: [['001', ['IC', '(TT1)'], 'T1 : Fonction C (Repos), 30 s'], ['002', ['T1', '(Q8)']]]
    },
    'deux-sens': {
      logo: [['N1', 'NOT', ['I3']], ['O1', 'OR', ['N1', 'I2']], ['O2', 'OR', ['N1', 'I1']], ['B1', 'RS', { S: 'I1', R: 'O1' }], ['B2', 'RS', { S: 'I2', R: 'O2' }], ['Q1', 'out', ['B1']], ['Q2', 'out', ['B2']]],
      zelio: [['001', [[['I1'], ['Q1']], 'I3', '/Q2', '(Q1)']], ['002', [[['I2'], ['Q2']], 'I3', '/Q1', '(Q2)']]]
    },
    'corriger-moteur': moteur,
    'eclairage-nuit': { logo: [['A1', 'AND', ['I10', 'I11']], ['Q8', 'out', ['A1']]], zelio: [['001', ['IA', 'IB', '(Q8)']]] },
    'clignotant': {
      logo: [['N1', 'NOT', ['I5']], ['B1', CLIGN, { En: 'N1' }, '1 s / 1 s'], ['Q4', 'out', ['B1']]],
      zelio: [['001', ['/I5', '(TT1)'], 'T1 : Fonction L (Clignoteur), tA = 1 s, tB = 1 s'], ['002', ['T1', '(Q4)']]]
    },
    'eclairage-presence': {
      logo: [['B1', 'Retard au\ndéclenchement', { Trg: 'I10' }, '60 s'], ['A1', 'AND', ['I11', 'B1']], ['Q8', 'out', ['A1']]],
      zelio: [['001', ['IA', '(TT1)'], 'T1 : Fonction C (Repos), 60 s'], ['002', ['T1', 'IB', '(Q8)']]]
    },
    'portail': {
      logo: [['B1', 'RS', { S: 'I6', R: 'I7' }], ['Q5', 'out', ['B1']], ['Q7', 'out', ['B1']]],
      zelio: [['001', [[['I6'], ['Q5']], '/I7', '(Q5)']], ['002', ['Q5', '(Q7)']]]
    },
    'corriger-deux-sens': {
      logo: [['A1', 'AND', ['I3', 'I4']], ['N1', 'NOT', ['A1']], ['O1', 'OR', ['N1', 'I2']], ['O2', 'OR', ['N1', 'I1']], ['B1', 'RS', { S: 'I1', R: 'O1' }], ['B2', 'RS', { S: 'I2', R: 'O2' }], ['Q1', 'out', ['B1']], ['Q2', 'out', ['B2']]],
      zelio: [['001', [[['I1'], ['Q1']], 'I3', 'I4', '/Q2', '(Q1)']], ['002', [[['I2'], ['Q2']], 'I3', 'I4', '/Q1', '(Q2)']]]
    },
    'portail-auto': {
      logo: [['N1', 'NOT', ['I9']], ['N2', 'NOT', ['I8']], ['A1', 'AND', ['N1', 'N2']], ['O1', 'OR', ['I6', 'A1']], ['B1', 'RS', { S: 'O1', R: 'I7' }],
        ['B2', RETARD, { Trg: 'I7' }, '10 s'], ['O2', 'OR', ['I8', 'B1']], ['B3', 'RS', { S: 'B2', R: 'O2' }], ['O3', 'OR', ['B1', 'B3']],
        ['Q5', 'out', ['B1']], ['Q6', 'out', ['B3']], ['Q7', 'out', ['O3']]],
      zelio: [['001', [[['I6'], ['Q5'], ['M1']], '/I7', '(Q5)']], ['002', ['Q6', '/I9', '(M1)'], 'M1 : réouverture quand un obstacle coupe la cellule pendant la fermeture'],
        ['003', ['I7', '(TT1)'], 'T1 : Fonction A (Travail), 10 s'], ['004', [[['T1'], ['Q6']], '/I8', '/Q5', '(Q6)']], ['005', [[['Q5'], ['Q6']], '(Q7)']]]
    },
    'portail-feu': {
      logo: [['B1', 'RS', { S: 'I6', R: 'I7' }], ['B2', RETARD, { Trg: 'B1' }, '3 s'], ['B3', CLIGN, { En: 'B1' }, '1 s / 1 s'], ['Q5', 'out', ['B2']], ['Q7', 'out', ['B3']]],
      zelio: [['001', [[['I6'], ['M1']], '/I7', '(M1)']], ['002', ['M1', '(TT1)'], 'T1 : Fonction A (Travail), 3 s'], ['003', ['T1', '(Q5)']],
        ['004', ['M1', '(TT2)'], 'T2 : Fonction L (Clignoteur), tA = 1 s, tB = 1 s'], ['005', ['T2', '(Q7)']]]
    },
    'volet-roulant': {
      logo: [['O1', 'OR', ['I3', 'I2']], ['O2', 'OR', ['I3', 'I1']], ['B1', 'Relais de\npassage', { Trg: 'I1', R: 'O1' }, '25 s'], ['B2', 'Relais de\npassage', { Trg: 'I2', R: 'O2' }, '25 s'],
        ['Q1', 'out', ['B1']], ['Q2', 'out', ['B2']]],
      zelio: [['001', ['I1', '/Q2', '(S:Q1)']], ['002', ['I2', '/Q1', '(S:Q2)']], ['003', ['I3', '(R:Q1)']], ['004', ['I3', '(R:Q2)']],
        ['005', ['T1', '(R:Q1)']], ['006', ['T1', '(R:Q2)']], ['007', [[['Q1'], ['Q2']], '(TT1)'], 'T1 : Fonction A (Travail), 25 s']]
    }
  };
  Object.assign(global.PROGRAMMES, {
    'feu-tricolore': {
      logo: [['N1', 'NOT', ['I3']], ['B1', 'RS', { S: 'I1', R: 'N1' }], ['B2', CLIGN, { En: 'B1' }, '8 s / 8 s'], ['N2', 'NOT', ['B2']], ['A1', 'AND', ['N2', 'B1']],
        ['B3', RETARD, { Trg: 'A1' }, '6 s'], ['N3', 'NOT', ['B3']], ['A2', 'AND', ['A1', 'N3']], ['A3', 'AND', ['A1', 'B3']],
        ['Q4', 'out', ['B2']], ['Q3', 'out', ['A2']], ['Q7', 'out', ['A3']]],
      zelio: [['001', [[['I1'], ['M1']], 'I3', '(M1)']], ['002', ['M1', '(TT1)'], 'T1 : Fonction L (Clignoteur), tA = 8 s, tB = 8 s'], ['003', ['T1', '(Q4)']],
        ['004', ['/T1', 'M1', '(TT2)'], 'T2 : Fonction A (Travail), 6 s'], ['005', ['/T1', 'M1', '/T2', '(Q3)']], ['006', ['/T1', 'M1', 'T2', '(Q7)']]]
    },
    'inversion-temps-mort': {
      logo: [['A1', 'AND', ['I3', 'I4', 'I5']], ['N1', 'NOT', ['A1']], ['O1', 'OR', ['N1', 'I2']], ['O2', 'OR', ['N1', 'I1']], ['B1', 'RS', { S: 'I1', R: 'O1' }], ['B2', 'RS', { S: 'I2', R: 'O2' }],
        ['B3', RETARD, { Trg: 'B1' }, '3 s'], ['B4', RETARD, { Trg: 'B2' }, '3 s'], ['O3', 'OR', ['B3', 'B4']], ['N2', 'NOT', ['O3']], ['O4', 'OR', ['B1', 'B2']], ['A2', 'AND', ['O4', 'N2']],
        ['Q1', 'out', ['B3']], ['Q2', 'out', ['B4']], ['Q3', 'out', ['O3']], ['Q4', 'out', ['A2']]],
      zelio: [['001', [[['I1'], ['M1']], 'I3', 'I4', 'I5', '/I2', '(M1)']], ['002', [[['I2'], ['M2']], 'I3', 'I4', 'I5', '/I1', '(M2)']], ['003', ['M1', '(TT1)'], 'T1 : Fonction A (Travail), 3 s'],
        ['004', ['M2', '(TT2)'], 'T2 : Fonction A (Travail), 3 s'], ['005', ['T1', '(Q1)']], ['006', ['T2', '(Q2)']], ['007', [[['Q1'], ['Q2']], '(Q3)']], ['008', [[['M1'], ['M2']], '/Q1', '/Q2', '(Q4)']]]
    },
    'portail-complet': {
      logo: [['N1', 'NOT', ['I9']], ['N2', 'NOT', ['I8']], ['A1', 'AND', ['N1', 'N2']], ['O1', 'OR', ['I6', 'A1']], ['N3', 'NOT', ['I4']], ['O2', 'OR', ['I7', 'N3']], ['B1', 'RS', { S: 'O1', R: 'O2' }],
        ['B2', RETARD, { Trg: 'I7' }, '10 s'], ['O3', 'OR', ['I8', 'B1', 'N3']], ['B3', 'RS', { S: 'B2', R: 'O3' }], ['O4', 'OR', ['B1', 'B3']], ['B4', CLIGN, { En: 'O4' }, '1 s / 1 s'],
        ['Q5', 'out', ['B1']], ['Q6', 'out', ['B3']], ['Q7', 'out', ['B4']]],
      zelio: [['001', [[['I6'], ['Q5'], ['M1']], '/I7', 'I4', '(Q5)']], ['002', ['Q6', '/I9', 'I4', '(M1)']], ['003', ['I7', '(TT1)'], 'T1 : Fonction A (Travail), 10 s'],
        ['004', [[['T1'], ['Q6']], '/I8', '/Q5', 'I4', '(Q6)']], ['005', [[['Q5'], ['Q6']], '(TT2)'], 'T2 : Fonction L (Clignoteur), tA = 1 s, tB = 1 s'], ['006', ['T2', '(Q7)']]]
    },
    'battant-pieton': {
      logo: [['B1', RFRONT, { Trg: 'I1' }, '11 s'], ['B2', RFRONT, { Trg: 'I2' }, '11 s'], ['O1', 'OR', ['B1', 'B2']],
        ['Q1', 'out', ['B1']], ['Q2', 'out', ['B2']], ['Q7', 'out', ['O1']]],
      zelio: [['001', ['I1', '(TT1)'], 'T1 : Fonction B (Passage), 11 s'], ['002', ['T1', '(Q1)']],
        ['003', ['I2', '(TT2)'], 'T2 : Fonction B (Passage), 11 s'], ['004', ['T2', '(Q2)']],
        ['005', [[['Q1'], ['Q2']], '(Q7)']]]
    },
    'battant-auto': {
      logo: [['B1', RFRONT, { Trg: 'I1' }, '11 s'],
        ['B2', RMEM, { Trg: 'I1', R: 'B3' }, '3 s'], ['B3', RFRONT, { Trg: 'B2' }, '11 s'],
        ['B4', RMEM, { Trg: 'I1', R: 'B5' }, '25 s'], ['B5', RFRONT, { Trg: 'B4' }, '11 s'],
        ['B6', RMEM, { Trg: 'I1', R: 'B7' }, '28 s'], ['B7', RFRONT, { Trg: 'B6' }, '11 s'],
        ['O1', 'OR', ['B1', 'B3', 'B5', 'B7']],
        ['Q1', 'out', ['B1']], ['Q3', 'out', ['B3']], ['Q4', 'out', ['B5']], ['Q2', 'out', ['B7']], ['Q7', 'out', ['O1']]],
      zelio: [['001', ['I1', '(TT1)'], 'T1 : Fonction B (Passage), 11 s'], ['002', ['T1', '(Q1)']],
        ['003', ['I1', '(S:M1)']], ['004', ['M1', '(TT2)'], 'T2 : Fonction A (Travail), 3 s'], ['005', ['T2', '(TT3)'], 'T3 : Fonction B (Passage), 11 s'], ['006', ['T3', '(Q3)']], ['007', ['T3', '(R:M1)']],
        ['008', ['I1', '(S:M2)']], ['009', ['M2', '(TT4)'], 'T4 : Fonction A (Travail), 25 s'], ['010', ['T4', '(TT5)'], 'T5 : Fonction B (Passage), 11 s'], ['011', ['T5', '(Q4)']], ['012', ['T5', '(R:M2)']],
        ['013', ['I1', '(S:M3)']], ['014', ['M3', '(TT6)'], 'T6 : Fonction A (Travail), 28 s'], ['015', ['T6', '(TT7)'], 'T7 : Fonction B (Passage), 11 s'], ['016', ['T7', '(Q2)']], ['017', ['T7', '(R:M3)']],
        ['018', [[['Q1'], ['Q2'], ['Q3'], ['Q4']], '(Q7)']]]
    },
    'battant-trois-boutons': {
      logo: [['O1', 'OR', ['I1', 'I2', 'I3']], ['B1', RFRONT, { Trg: 'O1' }, '11 s'],
        ['O2', 'OR', ['I2', 'I3']], ['B2', RMEM, { Trg: 'O2', R: 'B3' }, '3 s'], ['B3', RFRONT, { Trg: 'B2' }, '11 s'],
        ['B4', RMEM, { Trg: 'I3', R: 'B6' }, '44 s'], ['O3', 'OR', ['B4', 'I4']], ['B6', RFRONT, { Trg: 'O3' }, '11 s'],
        ['B7', RMEM, { Trg: 'I1', R: 'B10' }, '26 s'], ['B8', RMEM, { Trg: 'I3', R: 'B10' }, '47 s'], ['B9', RMEM, { Trg: 'I4', R: 'B10' }, '3 s'],
        ['O4', 'OR', ['B7', 'B8', 'B9']], ['B10', RFRONT, { Trg: 'O4' }, '11 s'],
        ['O5', 'OR', ['B1', 'B3', 'B6', 'B10']],
        ['Q1', 'out', ['B1']], ['Q3', 'out', ['B3']], ['Q4', 'out', ['B6']], ['Q2', 'out', ['B10']], ['Q7', 'out', ['O5']]],
      zelio: [['001', [[['I1'], ['I2'], ['I3']], '(TT1)'], 'T1 : Fonction B (Passage), 11 s'], ['002', ['T1', '(Q1)']],
        ['003', [[['I2'], ['I3']], '(S:M1)']], ['004', ['M1', '(TT2)'], 'T2 : Fonction A (Travail), 3 s'], ['005', ['T2', '(TT3)'], 'T3 : Fonction B (Passage), 11 s'], ['006', ['T3', '(Q3)']], ['007', ['T3', '(R:M1)']],
        ['008', ['I3', '(S:M2)']], ['009', ['M2', '(TT4)'], 'T4 : Fonction A (Travail), 44 s'], ['010', [[['T4'], ['I4']], '(TT5)'], 'T5 : Fonction B (Passage), 11 s'], ['011', ['T5', '(Q4)']], ['012', ['T5', '(R:M2)']],
        ['013', ['I1', '(S:M3)']], ['014', ['M3', '(TT6)'], 'T6 : Fonction A (Travail), 26 s'],
        ['015', ['I3', '(S:M4)']], ['016', ['M4', '(TT7)'], 'T7 : Fonction A (Travail), 47 s'],
        ['017', ['I4', '(S:M5)']], ['018', ['M5', '(TT8)'], 'T8 : Fonction A (Travail), 3 s'],
        ['019', [[['T6'], ['T7'], ['T8']], '(TT9)'], 'T9 : Fonction B (Passage), 11 s'], ['020', ['T9', '(Q2)']], ['021', ['T9', '(R:M3)']], ['022', ['T9', '(R:M4)']], ['023', ['T9', '(R:M5)']],
        ['024', [[['Q1'], ['Q2'], ['Q3'], ['Q4']], '(Q7)']]]
    },
    'battant-corriger-defaut': {                                // programme fourni à corriger : les sorties des deux vantaux sont inversées
      logo: [['B1', RFRONT, { Trg: 'I1' }, '11 s'], ['B2', RETARD, { Trg: 'B1' }, '3 s'], ['B3', RFRONT, { Trg: 'B2' }, '11 s'],
        ['B4', RFRONT, { Trg: 'I2' }, '11 s'], ['B5', RETARD, { Trg: 'B4' }, '3 s'], ['B6', RFRONT, { Trg: 'B5' }, '11 s'],
        ['O1', 'OR', ['B1', 'B3', 'B4', 'B6']],
        ['Q3', 'out', ['B1']], ['Q1', 'out', ['B3']], ['Q2', 'out', ['B4']], ['Q4', 'out', ['B6']], ['Q7', 'out', ['O1']]],
      zelio: [['001', ['I1', '(TT1)'], 'T1 : Fonction B (Passage), 11 s'], ['002', ['T1', '(Q3)']],
        ['003', ['T1', '(TT2)'], 'T2 : Fonction A (Travail), 3 s'], ['004', ['T2', '(TT3)'], 'T3 : Fonction B (Passage), 11 s'], ['005', ['T3', '(Q1)']],
        ['006', ['I2', '(TT4)'], 'T4 : Fonction B (Passage), 11 s'], ['007', ['T4', '(Q2)']],
        ['008', ['T4', '(TT5)'], 'T5 : Fonction A (Travail), 3 s'], ['009', ['T5', '(TT6)'], 'T6 : Fonction B (Passage), 11 s'], ['010', ['T6', '(Q4)']],
        ['011', [[['Q1'], ['Q2'], ['Q3'], ['Q4']], '(Q7)']]]
    }
  });
  global.PROGRAMMES['corriger-portail'] = global.PROGRAMMES['portail-auto'];
  // niveau 5 : assemblages
  const inv = global.PROGRAMMES['inversion-temps-mort'];
  global.PROGRAMMES['atelier-complet'] = {
    logo: inv.logo.concat([['B5', 'Interrupteur\nd’escalier', { Trg: 'I12' }, '30 s'], ['B6', 'Retard au\ndéclenchement', { Trg: 'I10' }, '60 s'], ['A3', 'AND', ['I11', 'B6']], ['O5', 'OR', ['B5', 'A3', 'O3']], ['Q8', 'out', ['O5']]]),
    zelio: inv.zelio.concat([['009', ['IC', '(TT3)'], 'T3 : Fonction C (Repos), 30 s'], ['010', ['IA', '(TT4)'], 'T4 : Fonction C (Repos), 60 s'], ['011', [[['T3'], ['T4', 'IB'], ['Q3']], '(Q8)']]])
  };
  global.PROGRAMMES['corriger-atelier'] = global.PROGRAMMES['atelier-complet'];
  global.PROGRAMMES['feu-pieton'] = {
    logo: [['N1', 'NOT', ['I3']], ['B1', 'RS', { S: 'I1', R: 'N1' }], ['B2', CLIGN, { En: 'B1' }, '8 s / 8 s'], ['N2', 'NOT', ['B2']], ['A1', 'AND', ['N2', 'B1']],
      ['B3', RETARD, { Trg: 'A1' }, '6 s'], ['B4', RETARD, { Trg: 'A1' }, '3 s'], ['B5', 'RS', { S: 'I6', R: 'B2' }], ['A4', 'AND', ['B4', 'B5']], ['O1', 'OR', ['B3', 'A4']],
      ['N3', 'NOT', ['O1']], ['A2', 'AND', ['A1', 'N3']], ['A3', 'AND', ['A1', 'O1']], ['Q4', 'out', ['B2']], ['Q3', 'out', ['A2']], ['Q7', 'out', ['A3']]],
    zelio: [['001', [[['I1'], ['M1']], 'I3', '(M1)']], ['002', ['M1', '(TT1)'], 'T1 : Fonction L (Clignoteur), tA = 8 s, tB = 8 s'], ['003', ['T1', '(Q4)']],
      ['004', ['/T1', 'M1', '(TT2)'], 'T2 : Fonction A (Travail), 6 s'], ['005', ['/T1', 'M1', '(TT3)'], 'T3 : Fonction A (Travail), 3 s'], ['006', [[['I6'], ['M2']], '/T1', '(M2)']],
      ['007', [[['T2'], ['T3', 'M2']], '(M3)']], ['008', ['/T1', 'M1', '/M3', '(Q3)']], ['009', ['/T1', 'M1', 'M3', '(Q7)']]]
  };
  // scénario « magasin » : tapis, éclairage, porte
  Object.assign(global.PROGRAMMES, {
    'tapis-caisse': {
      logo: [['N1', 'NOT', ['I3']], ['N2', 'NOT', ['I9']], ['O1', 'OR', ['N1', 'N2']], ['B1', 'RS', { S: 'I1', R: 'O1' }], ['Q1', 'out', ['B1']], ['Q3', 'out', ['B1']]],
      zelio: [['001', [[['I1'], ['Q1']], 'I3', 'I9', '(Q1)']], ['002', ['Q1', '(Q3)']]]
    },
    'eclairage-magasin': {
      logo: [['B1', 'Relais à\nimpulsion', { Trg: 'I12' }], ['B2', 'Retard au\ndéclenchement', { Trg: 'I10' }, '120 s'], ['A1', 'AND', ['I11', 'B2']], ['O1', 'OR', ['B1', 'A1']], ['Q8', 'out', ['O1']]],
      zelio: [['001', ['IC', '(M1)'], 'M1 : bobine de type « Actif sur front (Télérupteur) »'], ['002', ['IA', '(TT1)'], 'T1 : Fonction C (Repos), 120 s'], ['003', [[['M1'], ['T1', 'IB']], '(Q8)']]]
    },
    'tapis-urgence': {
      logo: [['A1', 'AND', ['I3', 'I4', 'I5']], ['N1', 'NOT', ['A1']], ['O1', 'OR', ['N1', 'I2']], ['O2', 'OR', ['N1', 'I1']], ['B1', 'RS', { S: 'I1', R: 'O1' }], ['B2', 'RS', { S: 'I2', R: 'O2' }],
        ['O3', 'OR', ['B1', 'B2']], ['A2', 'AND', ['I4', 'I5']], ['N3', 'NOT', ['A2']], ['B3', CLIGN, { En: 'N3' }, '1 s / 1 s'],
        ['Q1', 'out', ['B1']], ['Q2', 'out', ['B2']], ['Q3', 'out', ['O3']], ['Q4', 'out', ['B3']]],
      zelio: [['001', [[['I1'], ['Q1']], 'I3', 'I4', 'I5', '/I2', '/Q2', '(Q1)']], ['002', [[['I2'], ['Q2']], 'I3', 'I4', 'I5', '/I1', '/Q1', '(Q2)']], ['003', [[['Q1'], ['Q2']], '(Q3)']],
        ['004', [[['/I4'], ['/I5']], '(TT1)'], 'T1 : Fonction L (Clignoteur), tA = 1 s, tB = 1 s'], ['005', ['T1', '(Q4)']]]
    },
    'tapis-bourrage': {
      logo: [['N1', 'NOT', ['I3']], ['N2', 'NOT', ['I9']], ['B2', RETARD, { Trg: 'N2' }, '5 s'], ['O1', 'OR', ['N1', 'B2']], ['B1', 'RS', { S: 'I1', R: 'O1' }], ['B3', 'RS', { S: 'B2', R: 'N1' }],
        ['B4', 'Relais de passage\ndéclenché par front', { Trg: 'B2' }, '2 s'], ['N3', 'NOT', ['B4']], ['N4', 'NOT', ['B1']], ['A1', 'AND', ['B1', 'N3']], ['A2', 'AND', ['B4', 'N4']],
        ['Q1', 'out', ['A1']], ['Q2', 'out', ['A2']], ['Q3', 'out', ['B1']], ['Q4', 'out', ['B3']]],
      zelio: [['001', [[['I1'], ['M1']], 'I3', '/T1', '(M1)']], ['002', ['/I9', '(TT1)'], 'T1 : Fonction A (Travail), 5 s'], ['003', ['T1', '(TT2)'], 'T2 : Fonction B (Passage), 2 s'],
        ['004', [[['T1'], ['M2']], 'I3', '(M2)']], ['005', ['M1', '/T2', '(Q1)']], ['006', ['T2', '/M1', '(Q2)']], ['007', ['M1', '(Q3)']], ['008', ['M2', '(Q4)']]]
    },
    'porte-magasin': {
      logo: [['N1', 'NOT', ['I9']], ['N2', 'NOT', ['I8']], ['A1', 'AND', ['N1', 'N2']], ['O1', 'OR', ['I10', 'A1']], ['B1', 'RS', { S: 'O1', R: 'I7' }],
        ['B2', 'Retard au\ndéclenchement', { Trg: 'I10' }, '5 s'], ['N3', 'NOT', ['B2']], ['A2', 'AND', ['I7', 'N3', 'I9']], ['O2', 'OR', ['I8', 'B1']], ['B3', 'RS', { S: 'A2', R: 'O2' }], ['O3', 'OR', ['B1', 'B3']],
        ['Q5', 'out', ['B1']], ['Q6', 'out', ['B3']], ['Q7', 'out', ['O3']]],
      zelio: [['001', [[['IA'], ['Q5'], ['M1']], '/I7', '(Q5)']], ['002', ['Q6', '/I9', '(M1)'], 'M1 : réouverture quand un obstacle coupe la cellule pendant la fermeture'],
        ['003', ['IA', '(TT1)'], 'T1 : Fonction C (Repos), 5 s'], ['004', [[['I7'], ['Q6']], '/T1', '/I8', '/Q5', 'I9', '(Q6)']], ['005', [[['Q5'], ['Q6']], '(Q7)']]]
    },
    'portail-battant': {
      logo: [['B1', 'Relais de passage\ndéclenché par front', { Trg: 'I1' }, '11 s'], ['B2', RETARD, { Trg: 'B1' }, '3 s'], ['B3', 'Relais de passage\ndéclenché par front', { Trg: 'B2' }, '11 s'],
        ['B4', 'Relais de passage\ndéclenché par front', { Trg: 'I2' }, '11 s'], ['B5', RETARD, { Trg: 'B4' }, '3 s'], ['B6', 'Relais de passage\ndéclenché par front', { Trg: 'B5' }, '11 s'],
        ['O1', 'OR', ['B1', 'B3', 'B4', 'B6']],
        ['Q1', 'out', ['B1']], ['Q2', 'out', ['B6']], ['Q3', 'out', ['B3']], ['Q4', 'out', ['B4']], ['Q7', 'out', ['O1']]],
      zelio: [['001', ['I1', '(TT1)'], 'T1 : Fonction B (Passage), 11 s'], ['002', ['T1', '(Q1)']],
        ['003', ['T1', '(TT2)'], 'T2 : Fonction A (Travail), 3 s'], ['004', ['T2', '(TT3)'], 'T3 : Fonction B (Passage), 11 s'], ['005', ['T3', '(Q3)']],
        ['006', ['I2', '(TT4)'], 'T4 : Fonction B (Passage), 11 s'], ['007', ['T4', '(Q4)']],
        ['008', ['T4', '(TT5)'], 'T5 : Fonction A (Travail), 3 s'], ['009', ['T5', '(TT6)'], 'T6 : Fonction B (Passage), 11 s'], ['010', ['T6', '(Q2)']],
        ['011', [[['Q1'], ['Q2'], ['Q3'], ['Q4']], '(Q7)']]]
    }
  });
  global.PROGRAMMES['battant-corriger'] = global.PROGRAMMES['portail-battant'];
  const tu = global.PROGRAMMES['tapis-urgence'];
  global.PROGRAMMES['magasin-complet'] = {
    logo: tu.logo.concat([
      ['N4', 'NOT', ['I9']], ['N5', 'NOT', ['I8']], ['A3', 'AND', ['N4', 'N5']], ['O4', 'OR', ['I10', 'A3']], ['N6', 'NOT', ['I4']], ['O5', 'OR', ['I7', 'N6']], ['B4', 'RS', { S: 'O4', R: 'O5' }],
      ['B5', 'Retard au\ndéclenchement', { Trg: 'I10' }, '5 s'], ['N7', 'NOT', ['B5']], ['A4', 'AND', ['I7', 'N7', 'I9']], ['O6', 'OR', ['I8', 'B4', 'N6']], ['B6', 'RS', { S: 'A4', R: 'O6' }], ['O7', 'OR', ['B4', 'B6']],
      ['Q5', 'out', ['B4']], ['Q6', 'out', ['B6']], ['Q7', 'out', ['O7']],
      ['B7', 'Relais à\nimpulsion', { Trg: 'I12' }], ['B8', 'Retard au\ndéclenchement', { Trg: 'I10' }, '120 s'], ['A5', 'AND', ['I11', 'B8']], ['O8', 'OR', ['B7', 'A5', 'O3']], ['Q8', 'out', ['O8']]]),
    zelio: tu.zelio.concat([
      ['006', [[['IA'], ['Q5'], ['M1']], '/I7', 'I4', '(Q5)']], ['007', ['Q6', '/I9', 'I4', '(M1)'], 'M1 : réouverture sur obstacle pendant la fermeture'],
      ['008', ['IA', '(TT2)'], 'T2 : Fonction C (Repos), 5 s'], ['009', [[['I7'], ['Q6']], '/T2', '/I8', '/Q5', 'I4', 'I9', '(Q6)']], ['010', [[['Q5'], ['Q6']], '(Q7)']],
      ['011', ['IC', '(M2)'], 'M2 : bobine de type « Actif sur front (Télérupteur) »'], ['012', ['IA', '(TT3)'], 'T3 : Fonction C (Repos), 120 s'], ['013', [[['M2'], ['T3', 'IB'], ['Q3']], '(Q8)']]])
  };
})(window);
