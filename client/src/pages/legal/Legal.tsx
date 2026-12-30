import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { CONTACT_EMAIL, EDITOR, FOUNDER_LINKEDIN } from '../../config'
import { Page } from '../agence/public'

/** Date de la dernière mise à jour des pages légales. À changer à chaque nouvelle donnée ou nouveau prestataire. */
const UPDATED = '30 décembre 2026'
const Mail = () => <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>
const Updated = () => <p className="small muted">Mise à jour le {UPDATED}.</p>

function Table({ label, head, rows }: { label: string; head: string[]; rows: ReactNode[][] }) {
  return (
    <div className="tablewrap" tabIndex={0} role="region" aria-label={label}>
      <table className="t">
        <thead><tr>{head.map((h) => <th key={h} scope="col">{h}</th>)}</tr></thead>
        <tbody>{rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j} style={{ whiteSpace: 'normal' }}>{c}</td>)}</tr>)}</tbody>
      </table>
    </div>
  )
}

export function MentionsLegales() {
  return (
    <Page title="Mentions légales">
      <Updated />
      <h2>Éditeur</h2>
      <p>
        {EDITOR.company ? <>Bailio est édité par {EDITOR.company}{EDITOR.registration ? `, ${EDITOR.registration}` : ''}{EDITOR.address ? `, ${EDITOR.address}` : ''}.</> : <>Bailio est édité par Enzo Mercier, personne physique, fondateur du service{EDITOR.address ? `, ${EDITOR.address}` : ', à Montpellier'}.</>}{' '}
        {EDITOR.phone ? <>Téléphone : <a href={`tel:${EDITOR.phone.replace(/[^\d+]/g, '')}`}>{EDITOR.phone}</a>. </> : null}Email : <Mail />. <a href={FOUNDER_LINKEDIN} target="_blank" rel="noopener noreferrer">Profil professionnel</a>.
      </p>
      {EDITOR.vat ? <p>Numéro de TVA intracommunautaire : {EDITOR.vat}.</p> : null}
      {EDITOR.company ? null : <p>L’entreprise qui exploitera Bailio est en cours de création. Sa dénomination, son siège et son immatriculation figureront ici dès qu’elle existera.</p>}
      <p>Directeur de la publication : Enzo Mercier.</p>
      <h2>Hébergement</h2>
      <p>Le site et les données sont hébergés en Suisse par Infomaniak Network SA, rue Eugène-Marziano 25, 1227 Les Acacias (Genève), téléphone +41 22 820 35 44.</p>
      <h2>Propriété intellectuelle</h2>
      <p>La marque Bailio, le site et ses textes sont protégés. Les documents que vous créez vous appartiennent.</p>
      <h2>À savoir</h2>
      <p>Bailio n’est ni avocat, ni notaire, ni agent immobilier. Les modèles de mandat et de compromis doivent être relus par un professionnel du droit avant signature.</p>
    </Page>
  )
}

export function Conditions() {
  return (
    <Page title="Conditions d’utilisation">
      <Updated />
      <p>Ces conditions lient l’agence qui utilise Bailio et l’éditeur (<Link to="/mentions-legales">mentions légales</Link>). Vous les acceptez en ouvrant votre espace.</p>
      <h2>1. Le service</h2>
      <p>Bailio aide les professionnels de la transaction immobilière à suivre leurs ventes : estimation, mandat, annonce, visites, offres, compromis, acte et honoraires.</p>
      <h2>2. Votre espace</h2>
      <p>Il s’ouvre sans mot de passe. Tant que vous n’ajoutez pas votre email, il n’est accessible que depuis le navigateur où vous l’avez ouvert : si vous effacez les données de ce navigateur, il est perdu. Sans visite pendant 60 jours, cet espace est effacé.</p>
      <p>Une fois votre email ajouté, un lien envoyé à cette adresse ouvre votre espace. Protégez votre messagerie : qui y accède peut entrer.</p>
      <h2>3. Vos engagements</h2>
      <ul>
        <li>Saisir des informations exactes : elles sont reprises dans vos documents et vos annonces.</li>
        <li>Respecter les règles de votre profession, dont la loi du 2 janvier 1970 et la lutte contre le blanchiment.</li>
        <li>Informer vos clients de l’usage de leurs données, et n’écrire qu’à ceux qui l’acceptent.</li>
        <li>Ne rien déposer d’illicite.</li>
      </ul>
      <h2>4. Les documents</h2>
      <p>Bailio prépare des documents et calcule des dates. Vous les vérifiez avant de les signer ou de les envoyer. Les modèles de mandat et de compromis portent la mention « à faire relire » tant que vous n’avez pas confirmé leur relecture par un professionnel du droit.</p>
      <p>L’avis de valeur s’appuie sur les ventes publiées par l’État. Ce n’est pas une expertise.</p>
      <h2>5. Prix</h2>
      <p>Aucun paiement n’est demandé aujourd’hui. Avant toute offre payante, vous serez prévenu et votre accord vous sera demandé.</p>
      <h2>6. Disponibilité et responsabilité</h2>
      <p>Nous faisons le nécessaire pour que Bailio reste accessible et sauvegardé, sans pouvoir promettre l’absence de panne. L’éditeur répond de ses manquements dans les conditions du droit commun, mais pas des informations inexactes que vous avez saisies ni de l’usage de vos documents.</p>
      <h2>7. Données personnelles</h2>
      <p>Pour les données de vos clients, Bailio agit comme sous-traitant (article 28 du RGPD). Ces conditions valent contrat de sous-traitance, selon les engagements de la page <Link to="/confidentialite">Confidentialité</Link>.</p>
      <h2>8. Fin</h2>
      <p>Vous supprimez votre compte à tout moment depuis les réglages. L’agence et ses données disparaissent avec son dernier membre. Téléchargez-les avant.</p>
      <h2>9. Ancien service de location</h2>
      <p>Le service destiné aux propriétaires bailleurs est arrêté. Leurs documents restent à télécharger dans <Link to="/compte">leur compte</Link>, et leurs données sont effacées à leur demande.</p>
      <h2>10. Droit applicable</h2>
      <p>Le droit français s’applique. Pour toute réclamation : <Mail />.</p>
    </Page>
  )
}

export function Confidentialite() {
  return (
    <Page title="Confidentialité">
      <Updated />
      <h2>Qui est responsable</h2>
      <p>Pour votre compte : l’éditeur de Bailio, Enzo Mercier (<Link to="/mentions-legales">mentions légales</Link>), joignable à <Mail />. Pour les données de vos clients, vendeurs et acquéreurs : c’est votre agence. Bailio agit pour elle.</p>
      <h2>Ce que nous conservons</h2>
      <ul>
        <li>Votre nom, votre téléphone et, si vous l’ajoutez, votre email ; l’identité de l’agence (carte professionnelle, garantie, assurance).</li>
        <li>Les fiches de vos clients et prospects : identité, coordonnées, situation, recherche, et leur accord pour être contactés.</li>
        <li>Vos ventes : bien, photos, estimation, mandat, visites et bons signés, offres, compromis, acte, honoraires, documents déposés.</li>
        <li>Le questionnaire de conformité exigé par la lutte contre le blanchiment, avec la signature du client.</li>
        <li>L’objet, le destinataire et la date des messages envoyés, sans leur contenu.</li>
        <li>Les demandes reçues depuis vos annonces en ligne : nom, email, téléphone et message.</li>
        <li>Pour votre sécurité, vos appareils connectés : type, adresse IP, dates.</li>
      </ul>
      <h2>Pourquoi, et sur quelle base</h2>
      <Table label="Bases légales" head={['Ce que nous faisons', 'Base légale (RGPD, art. 6)']} rows={[
        ['Ouvrir votre espace, préparer vos documents, envoyer vos messages', 'Exécution du contrat'],
        ['Données de vos clients, acquéreurs et vendeurs', 'Traitées pour l’agence, sur la base qui lui revient (mandat, obligation légale, consentement)'],
        ['Relever les appareils et limiter les tentatives de connexion', 'Intérêt légitime : la sécurité'],
        ['Compter les visites des pages publiques, sans cookie ni identifiant', 'Intérêt légitime : savoir si le site est utile'],
        ['Répondre à une demande de contact', 'Mesures prises à votre demande'],
      ]} />
      <p>Aucune donnée n’est vendue. Aucune publicité. Aucune décision automatique : la vigilance proposée par le questionnaire de conformité est une aide, l’agence décide.</p>
      <h2>Où, et chez qui</h2>
      <Table label="Prestataires et services appelés" head={['Qui', 'Pour quoi', 'Où']} rows={[
        ['Infomaniak Network SA', 'Serveur, base de données et envoi des emails', 'Suisse, reconnue comme offrant une protection équivalente à celle de l’Union européenne'],
        ['IGN, Géoplateforme (service public)', 'Compléter l’adresse que vous tapez et afficher le fond de carte, demandés par notre serveur, sans le nom de vos clients', 'France'],
        ['data.gouv.fr (service public)', 'Lire les ventes de la commune. Seul le code de la commune est demandé', 'France'],
      ]} />
      <p>Les autres membres de votre agence voient tous ses dossiers. Une annonce en ligne montre la ville, jamais l’adresse exacte ni le nom du vendeur.</p>
      <h2>Vos clients : nos engagements</h2>
      <p>Bailio n’utilise leurs données que pour vous rendre le service, les garde confidentielles, les protège, ne fait appel qu’aux prestataires ci-dessus, vous aide à répondre à leurs demandes, vous prévient sans tarder en cas de fuite et les efface avec votre compte.</p>
      <h2>Combien de temps</h2>
      <ul>
        <li>L’espace de l’agence : tant que vous le gardez. L’effacement est immédiat à la suppression du compte.</li>
        <li>Un espace sans email : 60 jours après la dernière visite.</li>
        <li>Les liens de connexion : 30 minutes. Un appareil inutilisé : 30 jours.</li>
        <li>Les demandes de contact : dans notre messagerie, un an au plus.</li>
        <li>Les compteurs de visites : 13 mois.</li>
      </ul>
      <p>À vous de respecter les durées de votre métier : par exemple, les pièces de la lutte contre le blanchiment se gardent cinq ans après la fin de la relation (Code monétaire et financier, art. L561-12).</p>
      <h2>Ancien service de location</h2>
      <p>Les données des propriétaires, de leurs locataires et candidats ne servent plus qu’à leur rendre leurs documents. Les effacements annoncés continuent : candidatures après trois mois, justificatifs du locataire 30 jours après la fin du bail, reste du dossier trois ans après. Un propriétaire peut tout effacer depuis <Link to="/compte">son compte</Link>.</p>
      <h2>Vos droits</h2>
      <p>Vous pouvez consulter, corriger, télécharger ou effacer vos données, limiter leur usage ou vous y opposer, et dire ce qu’elles deviennent après votre décès. Le téléchargement et la suppression se font dans les réglages. Autre demande : <Mail />, réponse sous un mois. Client d’une agence : adressez-vous à elle, ou à nous qui transmettrons. Réclamation possible auprès de la CNIL (cnil.fr, 3 place de Fontenoy, TSA 80715, 75334 Paris Cedex 07).</p>
      <p><Link to="/cookies">Cookies et stockage dans le navigateur</Link></p>
    </Page>
  )
}

export function Cookies() {
  return (
    <Page title="Cookies">
      <Updated />
      <p>Bailio ne dépose aucun cookie : ni publicité, ni mesure d’audience d’un autre site, ni bouton de réseau social.</p>
      <h2>Visites comptées, sans cookie</h2>
      <p>Chaque page publique affichée ajoute 1 à un compteur du jour, avec le site d’où vous venez. Ni adresse IP, ni identifiant. Votre espace et les annonces ne sont pas comptés. Les réglages « Do Not Track » et « Global Privacy Control » sont respectés.</p>
      <h2>Ce qui reste dans votre navigateur</h2>
      <Table label="Stockage du navigateur" head={['Nom', 'À quoi il sert', 'Durée']} rows={[
        ['bailio.session', 'Garder votre espace ouvert', 'Jusqu’à la déconnexion, ou 30 jours sans visite (60 jours pour un espace sans email)'],
        ['bailio.boot, bailio.recover', 'Recharger une fois la page si elle s’est mal chargée', 'Le temps de l’onglet'],
      ]} />
      <p>Ces informations sont indispensables au service : la loi n’exige pas de bandeau de consentement (loi du 6 janvier 1978, article 82).</p>
    </Page>
  )
}

export function Accessibilite() {
  return (
    <Page title="Accessibilité">
      <Updated />
      <p>Nous voulons que chacun puisse utiliser Bailio, au clavier, avec un lecteur d’écran ou un écran agrandi.</p>
      <p>Les pages sont contrôlées automatiquement sur les règles WCAG 2.1 niveau AA. Aucun audit complet par un expert n’a encore été fait : la conformité est donc déclarée partielle.</p>
      <h2>À améliorer</h2>
      <ul>
        <li>Les documents PDF ne sont pas balisés pour les lecteurs d’écran.</li>
        <li>La carte des biens se consulte à la souris ; la liste des biens donne les mêmes informations.</li>
        <li>La signature se dessine au doigt ou à la souris.</li>
      </ul>
      <p>Une difficulté ? Écrivez à <Mail />. Sans réponse satisfaisante, vous pouvez saisir le <a href="https://www.defenseurdesdroits.fr" target="_blank" rel="noopener noreferrer">Défenseur des droits</a>.</p>
    </Page>
  )
}

export function Securite() {
  return (
    <Page title="Sécurité">
      <Updated />
      <ul>
        <li>Serveur en Suisse chez Infomaniak. La base de données n’est pas accessible depuis internet.</li>
        <li>Échanges chiffrés (HTTPS).</li>
        <li>Sauvegarde chaque nuit, gardée 14 jours.</li>
        <li>Pas de mot de passe à voler : un lien valable 30 minutes, une seule fois.</li>
        <li>Vos appareils connectés sont visibles dans les réglages, et se déconnectent d’un geste.</li>
        <li>Télécharger ou supprimer vos données demande un code envoyé par email.</li>
        <li>Chaque agence ne voit que ses propres dossiers.</li>
      </ul>
      <h2>Espace sans email</h2>
      <p>Il est protégé par une clé gardée dans votre navigateur. Toute personne qui utilise ce navigateur peut l’ouvrir. Pour de vrais clients, ajoutez votre email.</p>
      <h2>Signaler un problème</h2>
      <p>Écrivez à <Mail />.</p>
    </Page>
  )
}
