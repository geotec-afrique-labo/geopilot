/*
 * Cas publiés — confrontation de GéoLab et GéoFond à des exemples tirés d'ouvrages,
 * de guides ou de rapports d'essais réels.
 *
 * À remplir à partir de vos sources : recopier les données d'entrée et les résultats
 * publiés, avec la référence exacte (ouvrage, édition, page). Le dossier de validation
 * calcule ensuite l'écart entre le logiciel et la valeur publiée.
 *
 * Modèle (à dupliquer et compléter) :
 *
 *   {
 *       id: 'P-01',
 *       module: 'GéoFond',
 *       titre: 'Semelle isolée sur limon — exemple de l\'ouvrage X',
 *       reference: 'Auteur, Titre, éditeur, année, page',
 *       entrees: { 'Semelle': '…', 'Profil': '…' },
 *       // Tolérance relative conseillée : 1 à 2 % (arrondis de l'ouvrage)
 *       attendu: { kp: { v: 1.05, tolRel: 0.01, label: 'kp' }, s: { v: 12, tolRel: 0.02, unite: 'mm', label: 'Tassement' } },
 *       run: ({ F }) => {
 *           const r = F.calculer({ forme: 'rectangulaire', B: 2, L: 2, D: 1, categorie: 'argile', lignes: [...], charges: { ... } });
 *           return { kp: r.combinaisons[0].kp, s: r.tassement.s };
 *       }
 *   }
 */
module.exports = [];
