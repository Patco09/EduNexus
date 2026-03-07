/**
 * ╔══════════════════════════════════════════════════════╗
 * ║  EduNexus — Backend API                              ║
 * ║  Node.js + Express + SQLite                          ║
 * ║  Créé par Patrice Maho · SERVICE MP · 2026           ║
 * ╚══════════════════════════════════════════════════════╝
 *
 * INSTALLATION :
 *   npm install express better-sqlite3 jsonwebtoken cors bcryptjs
 *
 * LANCEMENT :
 *   node server.js
 *
 * L'API tourne sur http://localhost:3001
 */

const express    = require('express');
const Database   = require('better-sqlite3');
const jwt        = require('jsonwebtoken');
const bcrypt     = require('bcryptjs');
const cors       = require('cors');
const path       = require('path');

const app  = express();
const PORT = process.env.PORT || 3001;
const JWT_SECRET = process.env.JWT_SECRET || 'edunexus_secret_2026_africa';

// ── Middleware ──────────────────────────────────────────
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, '../frontend')));

// ── Base de données SQLite ──────────────────────────────
const db = new Database(path.join(__dirname, 'edunexus.db'));
db.pragma('journal_mode = WAL');

// ════════════════════════════════════════════════════════
//  INITIALISATION DES TABLES
// ════════════════════════════════════════════════════════
function initDB() {
  db.exec(`
    -- Écoles
    CREATE TABLE IF NOT EXISTS ecoles (
      id          TEXT PRIMARY KEY,
      nom         TEXT NOT NULL,
      type        TEXT,
      pays        TEXT,
      ville       TEXT,
      telephone   TEXT,
      email       TEXT,
      statut      TEXT DEFAULT 'actif',
      effectif    INTEGER DEFAULT 0,
      recouvrement INTEGER DEFAULT 0,
      created_at  TEXT DEFAULT (datetime('now'))
    );

    -- Utilisateurs (tous rôles)
    CREATE TABLE IF NOT EXISTS utilisateurs (
      id          TEXT PRIMARY KEY,
      ecole_id    TEXT,
      matricule   TEXT,
      nom         TEXT NOT NULL,
      prenom      TEXT NOT NULL,
      email       TEXT,
      code_acces  TEXT UNIQUE NOT NULL,
      role        TEXT NOT NULL, -- super_admin | admin_ecole | enseignant | eleve | parent
      actif       INTEGER DEFAULT 1,
      derniere_connexion TEXT,
      -- Champs spécifiques enseignant
      matiere     TEXT,
      heures      INTEGER,
      classes     TEXT,
      -- Champs spécifiques élève/parent
      classe      TEXT,
      age         INTEGER,
      sexe        TEXT,
      parent      TEXT,
      telephone   TEXT,
      pct_paiement INTEGER DEFAULT 0,
      -- Champ date naissance
      date_naissance TEXT,
      created_at  TEXT DEFAULT (datetime('now')),
      FOREIGN KEY (ecole_id) REFERENCES ecoles(id)
    );

    -- Classes
    CREATE TABLE IF NOT EXISTS classes (
      id          TEXT PRIMARY KEY,
      ecole_id    TEXT NOT NULL,
      nom         TEXT NOT NULL,
      effectif    INTEGER DEFAULT 0,
      prof_principal TEXT,
      salle       TEXT,
      created_at  TEXT DEFAULT (datetime('now')),
      FOREIGN KEY (ecole_id) REFERENCES ecoles(id)
    );

    -- Matières
    CREATE TABLE IF NOT EXISTS matieres (
      id          TEXT PRIMARY KEY,
      ecole_id    TEXT NOT NULL,
      nom         TEXT NOT NULL,
      icone       TEXT DEFAULT '📚',
      coefficient INTEGER DEFAULT 1,
      created_at  TEXT DEFAULT (datetime('now')),
      FOREIGN KEY (ecole_id) REFERENCES ecoles(id)
    );

    -- Notes
    CREATE TABLE IF NOT EXISTS notes (
      id          TEXT PRIMARY KEY,
      ecole_id    TEXT NOT NULL,
      eleve_id    TEXT NOT NULL,
      enseignant_id TEXT,
      matiere_id  TEXT NOT NULL,
      classe      TEXT,
      trimestre   TEXT NOT NULL,
      type_eval   TEXT NOT NULL,
      note        REAL NOT NULL CHECK (note >= 0 AND note <= 20),
      created_at  TEXT DEFAULT (datetime('now')),
      FOREIGN KEY (eleve_id) REFERENCES utilisateurs(id),
      FOREIGN KEY (matiere_id) REFERENCES matieres(id)
    );

    -- Paiements scolarité
    CREATE TABLE IF NOT EXISTS paiements (
      id          TEXT PRIMARY KEY,
      ecole_id    TEXT NOT NULL,
      eleve_id    TEXT NOT NULL,
      montant     INTEGER NOT NULL,
      mode        TEXT,
      reference   TEXT,
      statut      TEXT DEFAULT 'valide',
      date_paiement TEXT DEFAULT (date('now')),
      created_at  TEXT DEFAULT (datetime('now')),
      FOREIGN KEY (eleve_id) REFERENCES utilisateurs(id)
    );

    -- Absences / Présences
    CREATE TABLE IF NOT EXISTS absences (
      id          TEXT PRIMARY KEY,
      ecole_id    TEXT NOT NULL,
      eleve_id    TEXT NOT NULL,
      date_abs    TEXT NOT NULL,
      motif       TEXT,
      justifiee   INTEGER DEFAULT 0,
      created_at  TEXT DEFAULT (datetime('now')),
      FOREIGN KEY (eleve_id) REFERENCES utilisateurs(id)
    );

    -- Actualités
    CREATE TABLE IF NOT EXISTS actualites (
      id          TEXT PRIMARY KEY,
      ecole_id    TEXT,
      titre       TEXT NOT NULL,
      contenu     TEXT,
      couleur     TEXT DEFAULT 'var(--gold)',
      date_actu   TEXT,
      created_at  TEXT DEFAULT (datetime('now'))
    );

    -- Ressources pédagogiques
    CREATE TABLE IF NOT EXISTS ressources (
      id          TEXT PRIMARY KEY,
      titre       TEXT NOT NULL,
      type        TEXT,
      matiere     TEXT,
      niveau      TEXT,
      destinataire TEXT DEFAULT 'tous',
      description TEXT,
      fichier     TEXT,
      taille      TEXT,
      telechargements INTEGER DEFAULT 0,
      actif       INTEGER DEFAULT 1,
      date_pub    TEXT DEFAULT (date('now')),
      created_at  TEXT DEFAULT (datetime('now'))
    );

    -- Abonnements
    CREATE TABLE IF NOT EXISTS abonnements (
      id          TEXT PRIMARY KEY,
      ecole_id    TEXT NOT NULL,
      formule     TEXT NOT NULL,
      date_debut  TEXT NOT NULL,
      date_fin    TEXT NOT NULL,
      montant     INTEGER,
      mode_paiement TEXT,
      reference   TEXT,
      statut      TEXT DEFAULT 'actif',
      created_at  TEXT DEFAULT (datetime('now')),
      FOREIGN KEY (ecole_id) REFERENCES ecoles(id)
    );

    -- Logs activité
    CREATE TABLE IF NOT EXISTS logs (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      couleur     TEXT DEFAULT 'var(--text)',
      heure       TEXT,
      texte       TEXT NOT NULL,
      created_at  TEXT DEFAULT (datetime('now'))
    );
  `);
}

// ════════════════════════════════════════════════════════
//  DONNÉES INITIALES (Seed)
// ════════════════════════════════════════════════════════
function seedDB() {
  // Ne seeder que si la base est vide
  const count = db.prepare('SELECT COUNT(*) as c FROM ecoles').get();
  if (count.c > 0) return;

  console.log('🌱 Seeding database...');

  const insertEcole = db.prepare(`INSERT INTO ecoles (id,nom,type,pays,ville,telephone,email,statut,effectif,recouvrement) VALUES (?,?,?,?,?,?,?,?,?,?)`);
  const insertUser  = db.prepare(`INSERT INTO utilisateurs (id,ecole_id,matricule,nom,prenom,email,code_acces,role,actif,matiere,heures,classes,classe,age,sexe,parent,telephone,pct_paiement,date_naissance) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);
  const insertClasse = db.prepare(`INSERT INTO classes (id,ecole_id,nom,effectif,prof_principal,salle) VALUES (?,?,?,?,?,?)`);
  const insertMatiere = db.prepare(`INSERT INTO matieres (id,ecole_id,nom,icone,coefficient) VALUES (?,?,?,?,?)`);
  const insertNote = db.prepare(`INSERT INTO notes (id,ecole_id,eleve_id,enseignant_id,matiere_id,classe,trimestre,type_eval,note) VALUES (?,?,?,?,?,?,?,?,?)`);
  const insertLog = db.prepare(`INSERT INTO logs (couleur,heure,texte) VALUES (?,?,?)`);
  const insertActu = db.prepare(`INSERT INTO actualites (id,ecole_id,titre,contenu,couleur,date_actu) VALUES (?,?,?,?,?,?)`);
  const insertRes  = db.prepare(`INSERT INTO ressources (id,titre,type,matiere,niveau,destinataire,description,fichier,taille,telechargements) VALUES (?,?,?,?,?,?,?,?,?,?)`);

  // ── Écoles
  insertEcole.run('ECO-001',"Lycée Privé d'Excellence",'college_lycee',"Côte d'Ivoire",'Abidjan','+225 27 20 00 00','contact@lpe-edu.ci','actif',312,81);
  insertEcole.run('ECO-002','Collège Saint-Michel','college','Sénégal','Dakar','+221 77 00 00 00','contact@csm-edu.sn','actif',248,76);
  insertEcole.run('ECO-003','Lycée Moderne de Conakry','lycee','Guinée','Conakry','+224 62 00 00 00','contact@lmc-edu.gn','actif',190,68);

  // ── Super Admin
  insertUser.run('SA-001',null,null,'EduNexus','Administrateur','superadmin@edunexus.africa','NEXUS-MASTER-2026','super_admin',1,null,null,null,null,null,null,null,null,null,null);

  // ── Admins École
  insertUser.run('ADM-001','ECO-001',null,'Konaté','Jean-Paul','direction@lpe-edu.ci','ADM-LPE-9482','admin_ecole',1,null,null,null,null,null,null,null,null,null,null);
  insertUser.run('ADM-002','ECO-002',null,'Sow','Aminata','direction@csm-edu.sn','ADM-CSM-7731','admin_ecole',1,null,null,null,null,null,null,null,null,null,null);
  insertUser.run('ADM-003','ECO-003',null,'Barry','Ibrahim','direction@lmc-edu.gn','ADM-LMC-5519','admin_ecole',0,null,null,null,null,null,null,null,null,null,null);

  // ── Enseignants
  insertUser.run('ENS-001','ECO-001',null,'Konaté','Ibrahim','i.konate@lpe-edu.ci','ENS-LPE-4821','enseignant',1,'Mathématiques',20,'Tle C, Tle D',null,null,null,null,null,null,null);
  insertUser.run('ENS-002','ECO-001',null,'Diallo','Mariama','m.diallo@lpe-edu.ci','ENS-LPE-3360','enseignant',1,'Français',22,'4A, 3A, 1D',null,null,null,null,null,null,null);
  insertUser.run('ENS-003','ECO-001',null,'Camara','Ousmane','o.camara@lpe-edu.ci','ENS-LPE-7744','enseignant',1,'Anglais',18,'6A, 2nde A',null,null,null,null,null,null,null);
  insertUser.run('ENS-004','ECO-001',null,'Koné','Fatoumata','f.kone@lpe-edu.ci','ENS-LPE-2298','enseignant',1,'Physique-Chimie',18,'Tle C, Tle D',null,null,null,null,null,null,null);

  // ── Élèves
  insertUser.run('ELV-001','ECO-001','LPE001','Diallo','Konan','konan.diallo@eleve.lpe.ci','ELV-LPE-0001','eleve',1,null,null,null,'Terminale D',18,'M','Amadou Diallo','+225 07 11 22 33',75,'14/03/2007');
  insertUser.run('ELV-002','ECO-001','LPE002','Koné','Awa','awa.kone@eleve.lpe.ci','ELV-LPE-0002','eleve',1,null,null,null,'4ème A',14,'F','Mamadou Koné','+225 07 22 33 44',100,'10/05/2011');
  insertUser.run('ELV-003','ECO-001','LPE003','Barry','Moussa',null,'ELV-LPE-0003','eleve',0,null,null,null,'3ème A',15,'M','Ibrahima Barry','+225 07 33 44 55',0,'02/07/2010');
  insertUser.run('ELV-004','ECO-001','LPE004','Traoré','Fatou',null,'ELV-LPE-0004','eleve',1,null,null,null,'2nde A',16,'F','Sékou Traoré','+225 07 44 55 66',50,'18/02/2009');
  insertUser.run('ELV-005','ECO-001','LPE005','Bah','Ibrahim',null,'ELV-LPE-0005','eleve',1,null,null,null,'Terminale D',18,'M','Oumar Bah','+225 07 55 66 77',100,'06/11/2007');
  insertUser.run('ELV-006','ECO-001','LPE006','Diallo','Mariama',null,'ELV-LPE-0006','eleve',1,null,null,null,'1ère D',17,'F','Lamine Diallo','+225 07 66 77 88',25,'21/08/2008');
  insertUser.run('ELV-007','ECO-001','LPE007','Camara','Seydou',null,'ELV-LPE-0007','eleve',1,null,null,null,'Terminale C',18,'M','Djibril Camara','+225 07 77 88 99',100,'03/01/2007');
  insertUser.run('ELV-008','ECO-001','LPE008','Sow','Aïssatou',null,'ELV-LPE-0008','eleve',1,null,null,null,'5ème A',13,'F','Amadou Sow','+225 07 88 99 00',50,'14/06/2012');

  // ── Classes ECO-001
  insertClasse.run('CLS-001','ECO-001','6ème A',32,'M. Camara','B1');
  insertClasse.run('CLS-002','ECO-001','5ème A',30,'Mme Diallo','B2');
  insertClasse.run('CLS-003','ECO-001','4ème A',29,'M. Camara','B3');
  insertClasse.run('CLS-004','ECO-001','3ème A',27,'M. Koné','B4');
  insertClasse.run('CLS-005','ECO-001','2nde A',30,'M. Konaté','L1');
  insertClasse.run('CLS-006','ECO-001','1ère D',26,'Mme Diallo','L2');
  insertClasse.run('CLS-007','ECO-001','Terminale C',25,'M. Camara','L3');
  insertClasse.run('CLS-008','ECO-001','Terminale D',24,'M. Koné','L4');

  // ── Matières ECO-001
  insertMatiere.run('MAT-001','ECO-001','Mathématiques','📐',4);
  insertMatiere.run('MAT-002','ECO-001','Français','📝',4);
  insertMatiere.run('MAT-003','ECO-001','SVT','🌿',3);
  insertMatiere.run('MAT-004','ECO-001','Anglais','🌍',3);
  insertMatiere.run('MAT-005','ECO-001','Histoire-Géo','🗺️',3);
  insertMatiere.run('MAT-006','ECO-001','Physique-Chimie','⚗️',4);

  // ── Notes de démonstration (ELV-001 Terminale D)
  const notesDemo = [
    ['N-001','ECO-001','ELV-001','ENS-001','MAT-001','Terminale D','T2','Composition 2ème Trimestre',14],
    ['N-002','ECO-001','ELV-001','ENS-002','MAT-002','Terminale D','T2','Composition 2ème Trimestre',15],
    ['N-003','ECO-001','ELV-001','ENS-003','MAT-003','Terminale D','T2','Composition 2ème Trimestre',12],
    ['N-004','ECO-001','ELV-001','ENS-003','MAT-004','Terminale D','T2','Composition 2ème Trimestre',17],
    ['N-005','ECO-001','ELV-001','ENS-002','MAT-005','Terminale D','T2','Composition 2ème Trimestre',13],
    ['N-006','ECO-001','ELV-001','ENS-004','MAT-006','Terminale D','T2','Composition 2ème Trimestre',8],
    ['N-007','ECO-001','ELV-005','ENS-001','MAT-001','Terminale D','T2','Composition 2ème Trimestre',16],
    ['N-008','ECO-001','ELV-005','ENS-002','MAT-002','Terminale D','T2','Composition 2ème Trimestre',14],
    ['N-009','ECO-001','ELV-007','ENS-001','MAT-001','Terminale C','T2','Composition 2ème Trimestre',18],
    ['N-010','ECO-001','ELV-007','ENS-002','MAT-002','Terminale C','T2','Composition 2ème Trimestre',13],
  ];
  notesDemo.forEach(n => insertNote.run(...n));

  // ── Actualités
  insertActu.run('ACT-001','ECO-001','Remise des Bulletins du 2ème Trimestre','Rendez-vous à 9h00 dans la grande salle pour la cérémonie de remise des bulletins.','var(--gold)','05/03/2026');
  insertActu.run('ACT-002','ECO-001','Journée Portes Ouvertes','Invitez vos familles à découvrir notre établissement. Inscriptions 2026-2027 ouvertes.','var(--blue)','10/03/2026');
  insertActu.run('ACT-003','ECO-001','Début des Révisions BAC Blanc','Les révisions intensives débutent. Planning disponible auprès des professeurs.','var(--teal)','15/03/2026');

  // ── Ressources pédagogiques
  insertRes.run('RES-001','Cours Maths — Suites Numériques','cours','Mathématiques','terminal','tous','Suites arithmétiques et géométriques avec exemples.','cours_suites.pdf','1.2 Mo',47);
  insertRes.run('RES-002','Exercices corrigés — Fonctions dérivées','exercice','Mathématiques','lycee','tous','20 exercices progressifs avec corrections.','exo_derivees.pdf','890 Ko',63);
  insertRes.run('RES-003','Cours Français — La Dissertation','cours','Français','lycee','tous',"Méthodologie complète avec exemples de plans.",'cours_dissertation.pdf','2.1 Mo',81);
  insertRes.run('RES-004','Devoir Maison — Histoire Coloniale','devoir','Histoire-Géo','college','eleves',"Devoir sur la colonisation en Afrique de l'Ouest.",'dm_histoire.pdf','450 Ko',29);
  insertRes.run('RES-005','Fiche Révision — Réactions Chimiques','fiche','Physique-Chimie','lycee','tous','Réactions acido-basiques pour la Terminale.','fiche_chimie.pdf','600 Ko',55);
  insertRes.run('RES-006','Correction BAC Blanc Maths 2025','correction','Mathématiques','terminal','enseignants','Corrigé officiel réservé aux enseignants.','bac_blanc_maths.pdf','1.8 Mo',22);

  // ── Logs
  insertLog.run('var(--green)','08:44',"LPE · M. Konaté a saisi 28 notes en Terminale D");
  insertLog.run('var(--gold)', '08:32',"LPE · Admin a inscrit un nouvel élève : Fanta Kouyaté");
  insertLog.run('var(--blue)', '08:15',"CSM · Dakar — Nouvelle inscription : Ibrahima Fall");
  insertLog.run('var(--red)',  '07:58',"Paiement reçu : 80 000 FCFA — Konan Diallo (Mobile Money)");
  insertLog.run('var(--teal)','07:30',"SYSTEM — Backup automatique effectué (4 Go)");
  insertLog.run('var(--purple)','06:00',"EduNexus — 48 établissements en ligne · 99.8% uptime");

  console.log('✅ Database seeded successfully!');
}

// ════════════════════════════════════════════════════════
//  MIDDLEWARE AUTH
// ════════════════════════════════════════════════════════
function authMiddleware(req, res, next) {
  const header = req.headers.authorization;
  if (!header) return res.status(401).json({ error: 'Token manquant' });
  const token = header.split(' ')[1];
  try {
    req.user = jwt.verify(token, JWT_SECRET);
    next();
  } catch {
    res.status(401).json({ error: 'Token invalide ou expiré' });
  }
}

function requireRole(...roles) {
  return (req, res, next) => {
    if (!roles.includes(req.user.role)) return res.status(403).json({ error: 'Accès refusé' });
    next();
  };
}

function addLog(texte, couleur = 'var(--text)') {
  const heure = new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  db.prepare('INSERT INTO logs (couleur,heure,texte) VALUES (?,?,?)').run(couleur, heure, texte);
}

// ════════════════════════════════════════════════════════
//  ROUTES PUBLIQUES
// ════════════════════════════════════════════════════════

// POST /api/auth/login — Connexion par code d'accès
app.post('/api/auth/login', (req, res) => {
  const { code } = req.body;
  if (!code) return res.status(400).json({ error: 'Code requis' });

  const user = db.prepare('SELECT * FROM utilisateurs WHERE code_acces = ?').get(code.trim());
  if (!user) return res.status(401).json({ error: "Code d'accès invalide" });
  if (!user.actif) return res.status(403).json({ error: 'Compte désactivé. Contactez votre administrateur.' });

  // Mise à jour dernière connexion
  const now = new Date().toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  db.prepare('UPDATE utilisateurs SET derniere_connexion = ? WHERE id = ?').run(now, user.id);

  // Récupérer l'école si applicable
  let ecole = null;
  if (user.ecole_id) {
    ecole = db.prepare('SELECT * FROM ecoles WHERE id = ?').get(user.ecole_id);
  }

  addLog(`${user.prenom} ${user.nom} (${user.role}) connecté`, 'var(--green)');

  const token = jwt.sign(
    { id: user.id, role: user.role, ecole_id: user.ecole_id },
    JWT_SECRET,
    { expiresIn: '12h' }
  );

  // Ne pas retourner le code_acces dans la réponse
  const { code_acces, ...safeUser } = user;
  res.json({ token, user: safeUser, ecole });
});

// ════════════════════════════════════════════════════════
//  ROUTES PROTÉGÉES — ÉCOLES
// ════════════════════════════════════════════════════════

// GET /api/ecoles — Toutes les écoles (Super Admin)
app.get('/api/ecoles', authMiddleware, requireRole('super_admin'), (req, res) => {
  const ecoles = db.prepare('SELECT * FROM ecoles ORDER BY nom').all();
  // Ajouter l'admin de chaque école
  const result = ecoles.map(e => {
    const admin = db.prepare("SELECT id,nom,prenom,email,derniere_connexion,actif FROM utilisateurs WHERE ecole_id = ? AND role = 'admin_ecole' LIMIT 1").get(e.id);
    return { ...e, admin };
  });
  res.json(result);
});

// GET /api/ecoles/:id — Une école
app.get('/api/ecoles/:id', authMiddleware, (req, res) => {
  const ecole = db.prepare('SELECT * FROM ecoles WHERE id = ?').get(req.params.id);
  if (!ecole) return res.status(404).json({ error: 'École non trouvée' });
  res.json(ecole);
});

// POST /api/ecoles — Créer une école (Super Admin)
app.post('/api/ecoles', authMiddleware, requireRole('super_admin'), (req, res) => {
  const { nom, type, pays, ville, telephone, email } = req.body;
  if (!nom) return res.status(400).json({ error: 'Nom requis' });
  const id = 'ECO-' + Date.now();
  db.prepare('INSERT INTO ecoles (id,nom,type,pays,ville,telephone,email) VALUES (?,?,?,?,?,?,?)').run(id, nom, type, pays, ville, telephone, email);
  addLog(`Nouvelle école créée : ${nom}`, 'var(--gold)');
  res.status(201).json({ id, nom, type, pays, ville, telephone, email, statut: 'actif', effectif: 0, recouvrement: 0 });
});

// PATCH /api/ecoles/:id/statut — Toggle statut
app.patch('/api/ecoles/:id/statut', authMiddleware, requireRole('super_admin'), (req, res) => {
  const ecole = db.prepare('SELECT * FROM ecoles WHERE id = ?').get(req.params.id);
  if (!ecole) return res.status(404).json({ error: 'École non trouvée' });
  const newStatut = ecole.statut === 'actif' ? 'suspendu' : 'actif';
  db.prepare('UPDATE ecoles SET statut = ? WHERE id = ?').run(newStatut, req.params.id);
  addLog(`École ${ecole.nom} → ${newStatut}`, newStatut === 'actif' ? 'var(--green)' : 'var(--red)');
  res.json({ statut: newStatut });
});

// ════════════════════════════════════════════════════════
//  ROUTES — UTILISATEURS
// ════════════════════════════════════════════════════════

// GET /api/utilisateurs — liste filtrée
app.get('/api/utilisateurs', authMiddleware, (req, res) => {
  const { role, ecole_id } = req.query;
  let query = 'SELECT id,ecole_id,matricule,nom,prenom,email,role,actif,matiere,heures,classes,classe,age,sexe,parent,telephone,pct_paiement,date_naissance,derniere_connexion FROM utilisateurs WHERE 1=1';
  const params = [];
  if (role)     { query += ' AND role = ?';     params.push(role); }
  if (ecole_id) { query += ' AND ecole_id = ?'; params.push(ecole_id); }
  // Un admin école ne peut voir que ses propres utilisateurs
  if (req.user.role === 'admin_ecole') {
    query += ' AND ecole_id = ?'; params.push(req.user.ecole_id);
  }
  query += ' ORDER BY nom, prenom';
  res.json(db.prepare(query).all(...params));
});

// POST /api/utilisateurs — Créer un utilisateur
app.post('/api/utilisateurs', authMiddleware, requireRole('super_admin', 'admin_ecole'), (req, res) => {
  const { nom, prenom, email, role, ecole_id, matiere, classe, age, sexe, parent, telephone, date_naissance, matricule } = req.body;
  if (!nom || !prenom || !role) return res.status(400).json({ error: 'Champs requis manquants' });

  const targetEcoleId = req.user.role === 'admin_ecole' ? req.user.ecole_id : ecole_id;

  // Générer code d'accès unique
  const rolePrefix = { admin_ecole: 'ADM', enseignant: 'ENS', eleve: 'ELV', parent: 'PAR' };
  const ecoleSuffix = targetEcoleId ? targetEcoleId.replace('ECO-','') : '000';
  const code = (rolePrefix[role] || 'USR') + '-' + ecoleSuffix + '-' + Math.floor(1000 + Math.random() * 9000);

  const id = role.slice(0,3).toUpperCase() + '-' + Date.now();
  const mat = matricule || (targetEcoleId ? targetEcoleId.replace('ECO-','LPE') + String(Date.now()).slice(-3) : null);

  db.prepare(`INSERT INTO utilisateurs (id,ecole_id,matricule,nom,prenom,email,code_acces,role,actif,matiere,classe,age,sexe,parent,telephone,date_naissance) VALUES (?,?,?,?,?,?,?,?,1,?,?,?,?,?,?,?)`).run(id, targetEcoleId, mat, nom, prenom, email, code, role, matiere || null, classe || null, age || null, sexe || null, parent || null, telephone || null, date_naissance || null);

  addLog(`Nouveau ${role} créé : ${prenom} ${nom}`, 'var(--gold)');
  res.status(201).json({ id, nom, prenom, email, code_acces: code, role, actif: 1 });
});

// PATCH /api/utilisateurs/:id/actif — Toggle activation
app.patch('/api/utilisateurs/:id/actif', authMiddleware, requireRole('super_admin', 'admin_ecole'), (req, res) => {
  const u = db.prepare('SELECT * FROM utilisateurs WHERE id = ?').get(req.params.id);
  if (!u) return res.status(404).json({ error: 'Utilisateur non trouvé' });
  const newActif = u.actif ? 0 : 1;
  db.prepare('UPDATE utilisateurs SET actif = ? WHERE id = ?').run(newActif, req.params.id);
  addLog(`${u.prenom} ${u.nom} → ${newActif ? 'activé' : 'suspendu'}`, newActif ? 'var(--green)' : 'var(--red)');
  res.json({ actif: newActif });
});

// DELETE /api/utilisateurs/:id
app.delete('/api/utilisateurs/:id', authMiddleware, requireRole('super_admin', 'admin_ecole'), (req, res) => {
  const u = db.prepare('SELECT * FROM utilisateurs WHERE id = ?').get(req.params.id);
  if (!u) return res.status(404).json({ error: 'Utilisateur non trouvé' });
  db.prepare('DELETE FROM utilisateurs WHERE id = ?').run(req.params.id);
  addLog(`${u.prenom} ${u.nom} supprimé`, 'var(--red)');
  res.json({ success: true });
});

// ════════════════════════════════════════════════════════
//  ROUTES — CLASSES
// ════════════════════════════════════════════════════════

app.get('/api/classes', authMiddleware, (req, res) => {
  const ecoleId = req.user.role === 'admin_ecole' ? req.user.ecole_id : req.query.ecole_id;
  const classes = ecoleId
    ? db.prepare('SELECT * FROM classes WHERE ecole_id = ? ORDER BY nom').all(ecoleId)
    : db.prepare('SELECT * FROM classes ORDER BY nom').all();
  res.json(classes);
});

app.post('/api/classes', authMiddleware, requireRole('super_admin', 'admin_ecole'), (req, res) => {
  const { nom, effectif, prof_principal, salle } = req.body;
  if (!nom) return res.status(400).json({ error: 'Nom requis' });
  const ecoleId = req.user.role === 'admin_ecole' ? req.user.ecole_id : req.body.ecole_id;
  const id = 'CLS-' + Date.now();
  db.prepare('INSERT INTO classes (id,ecole_id,nom,effectif,prof_principal,salle) VALUES (?,?,?,?,?,?)').run(id, ecoleId, nom, effectif || 0, prof_principal || null, salle || null);
  addLog(`Nouvelle classe : ${nom}`, 'var(--blue)');
  res.status(201).json({ id, ecole_id: ecoleId, nom, effectif, prof_principal, salle });
});

app.delete('/api/classes/:id', authMiddleware, requireRole('super_admin', 'admin_ecole'), (req, res) => {
  db.prepare('DELETE FROM classes WHERE id = ?').run(req.params.id);
  res.json({ success: true });
});

// ════════════════════════════════════════════════════════
//  ROUTES — MATIÈRES
// ════════════════════════════════════════════════════════

app.get('/api/matieres', authMiddleware, (req, res) => {
  const ecoleId = req.user.role === 'admin_ecole' ? req.user.ecole_id : req.query.ecole_id;
  const matieres = ecoleId
    ? db.prepare('SELECT * FROM matieres WHERE ecole_id = ? ORDER BY nom').all(ecoleId)
    : db.prepare('SELECT * FROM matieres ORDER BY nom').all();
  res.json(matieres);
});

app.post('/api/matieres', authMiddleware, requireRole('super_admin', 'admin_ecole'), (req, res) => {
  const { nom, icone, coefficient } = req.body;
  if (!nom) return res.status(400).json({ error: 'Nom requis' });
  const ecoleId = req.user.role === 'admin_ecole' ? req.user.ecole_id : req.body.ecole_id;
  const id = 'MAT-' + Date.now();
  db.prepare('INSERT INTO matieres (id,ecole_id,nom,icone,coefficient) VALUES (?,?,?,?,?)').run(id, ecoleId, nom, icone || '📚', coefficient || 1);
  addLog(`Nouvelle matière : ${nom}`, 'var(--purple)');
  res.status(201).json({ id, ecole_id: ecoleId, nom, icone: icone || '📚', coefficient: coefficient || 1 });
});

app.delete('/api/matieres/:id', authMiddleware, requireRole('super_admin', 'admin_ecole'), (req, res) => {
  db.prepare('DELETE FROM matieres WHERE id = ?').run(req.params.id);
  res.json({ success: true });
});

// ════════════════════════════════════════════════════════
//  ROUTES — NOTES
// ════════════════════════════════════════════════════════

// GET /api/notes?eleve_id=&trimestre=&ecole_id=
app.get('/api/notes', authMiddleware, (req, res) => {
  const { eleve_id, trimestre, ecole_id, classe } = req.query;
  let q = `
    SELECT n.*, m.nom as matiere_nom, m.icone as matiere_ico, m.coefficient,
           u.nom as eleve_nom, u.prenom as eleve_prenom, u.matricule
    FROM notes n
    JOIN matieres m ON n.matiere_id = m.id
    JOIN utilisateurs u ON n.eleve_id = u.id
    WHERE 1=1
  `;
  const p = [];
  if (eleve_id)  { q += ' AND n.eleve_id = ?';  p.push(eleve_id); }
  if (trimestre) { q += ' AND n.trimestre = ?';  p.push(trimestre); }
  if (ecole_id)  { q += ' AND n.ecole_id = ?';   p.push(ecole_id); }
  if (classe)    { q += ' AND n.classe = ?';      p.push(classe); }
  // Élève ne voit que ses propres notes
  if (req.user.role === 'eleve') {
    q += ' AND n.eleve_id = ?'; p.push(req.user.id);
  }
  res.json(db.prepare(q).all(...p));
});

// POST /api/notes — Saisir une note
app.post('/api/notes', authMiddleware, requireRole('enseignant', 'admin_ecole', 'super_admin'), (req, res) => {
  const { eleve_id, matiere_id, classe, trimestre, type_eval, note } = req.body;
  if (!eleve_id || !matiere_id || !trimestre || !type_eval || note === undefined)
    return res.status(400).json({ error: 'Champs manquants' });
  if (note < 0 || note > 20) return res.status(400).json({ error: 'Note invalide (0-20)' });

  const ecoleId = req.user.ecole_id;
  const id = 'N-' + Date.now();
  db.prepare('INSERT INTO notes (id,ecole_id,eleve_id,enseignant_id,matiere_id,classe,trimestre,type_eval,note) VALUES (?,?,?,?,?,?,?,?,?)').run(id, ecoleId, eleve_id, req.user.id, matiere_id, classe || null, trimestre, type_eval, note);

  const eleve = db.prepare('SELECT nom,prenom FROM utilisateurs WHERE id = ?').get(eleve_id);
  const matiere = db.prepare('SELECT nom FROM matieres WHERE id = ?').get(matiere_id);
  addLog(`Note saisie : ${eleve?.prenom} ${eleve?.nom} — ${matiere?.nom} : ${note}/20`, 'var(--green)');
  res.status(201).json({ id, note });
});

// POST /api/notes/bulk — Saisie en masse
app.post('/api/notes/bulk', authMiddleware, requireRole('enseignant', 'admin_ecole'), (req, res) => {
  const { notes } = req.body; // [{eleve_id, note}, ...]
  if (!Array.isArray(notes)) return res.status(400).json({ error: 'Format invalide' });

  const { matiere_id, classe, trimestre, type_eval } = req.body;
  const ecoleId = req.user.ecole_id;
  const insertMany = db.prepare('INSERT OR REPLACE INTO notes (id,ecole_id,eleve_id,enseignant_id,matiere_id,classe,trimestre,type_eval,note) VALUES (?,?,?,?,?,?,?,?,?)');
  const insertAll = db.transaction((rows) => {
    for (const r of rows) {
      const id = 'N-' + Date.now() + Math.random().toString(36).slice(2,5);
      insertMany.run(id, ecoleId, r.eleve_id, req.user.id, matiere_id, classe, trimestre, type_eval, r.note);
    }
  });
  insertAll(notes);
  addLog(`${notes.length} notes saisies en masse par ${req.user.id}`, 'var(--green)');
  res.json({ success: true, count: notes.length });
});

// DELETE /api/notes/:id
app.delete('/api/notes/:id', authMiddleware, requireRole('enseignant', 'admin_ecole', 'super_admin'), (req, res) => {
  db.prepare('DELETE FROM notes WHERE id = ?').run(req.params.id);
  res.json({ success: true });
});

// GET /api/notes/bulletin/:eleve_id/:trimestre — Bulletin d'un élève
app.get('/api/notes/bulletin/:eleve_id/:trimestre', authMiddleware, (req, res) => {
  const { eleve_id, trimestre } = req.params;
  // Vérification accès
  if (req.user.role === 'eleve' && req.user.id !== eleve_id)
    return res.status(403).json({ error: 'Accès refusé' });

  const eleve = db.prepare('SELECT * FROM utilisateurs WHERE id = ?').get(eleve_id);
  if (!eleve) return res.status(404).json({ error: 'Élève non trouvé' });

  const notes = db.prepare(`
    SELECT m.nom as matiere, m.icone, m.coefficient, AVG(n.note) as moyenne,
           MAX(n.note) as max_note, MIN(n.note) as min_note, COUNT(n.id) as nb_notes
    FROM notes n
    JOIN matieres m ON n.matiere_id = m.id
    WHERE n.eleve_id = ? AND n.trimestre = ?
    GROUP BY n.matiere_id
    ORDER BY m.nom
  `).all(eleve_id, trimestre);

  const totalCoeff = notes.reduce((s, n) => s + n.coefficient, 0);
  const totalPoints = notes.reduce((s, n) => s + n.moyenne * n.coefficient, 0);
  const moyenne_generale = totalCoeff > 0 ? (totalPoints / totalCoeff).toFixed(2) : null;

  const ecole = eleve.ecole_id ? db.prepare('SELECT * FROM ecoles WHERE id = ?').get(eleve.ecole_id) : null;
  const admin = eleve.ecole_id ? db.prepare("SELECT nom,prenom FROM utilisateurs WHERE ecole_id = ? AND role = 'admin_ecole' LIMIT 1").get(eleve.ecole_id) : null;

  res.json({ eleve, ecole, admin, notes, moyenne_generale, trimestre });
});

// ════════════════════════════════════════════════════════
//  ROUTES — PAIEMENTS
// ════════════════════════════════════════════════════════

app.get('/api/paiements', authMiddleware, (req, res) => {
  const { eleve_id, ecole_id } = req.query;
  let q = `
    SELECT p.*, u.nom, u.prenom, u.matricule, u.classe
    FROM paiements p
    JOIN utilisateurs u ON p.eleve_id = u.id
    WHERE 1=1
  `;
  const params = [];
  if (eleve_id)  { q += ' AND p.eleve_id = ?';  params.push(eleve_id); }
  if (req.user.role === 'admin_ecole') { q += ' AND p.ecole_id = ?'; params.push(req.user.ecole_id); }
  else if (ecole_id) { q += ' AND p.ecole_id = ?'; params.push(ecole_id); }
  if (req.user.role === 'eleve') { q += ' AND p.eleve_id = ?'; params.push(req.user.id); }
  q += ' ORDER BY p.created_at DESC';
  res.json(db.prepare(q).all(...params));
});

app.post('/api/paiements', authMiddleware, requireRole('admin_ecole', 'super_admin'), (req, res) => {
  const { eleve_id, montant, mode, reference } = req.body;
  if (!eleve_id || !montant) return res.status(400).json({ error: 'Champs requis' });
  const ecoleId = req.user.role === 'admin_ecole' ? req.user.ecole_id : req.body.ecole_id;
  const id = 'PAY-' + Date.now();
  db.prepare('INSERT INTO paiements (id,ecole_id,eleve_id,montant,mode,reference) VALUES (?,?,?,?,?,?)').run(id, ecoleId, eleve_id, montant, mode || 'Espèces', reference || null);

  // Mettre à jour le % de paiement de l'élève (simplifié)
  const eleve = db.prepare('SELECT * FROM utilisateurs WHERE id = ?').get(eleve_id);
  const fraisClasses = {'6ème A':150000,'5ème A':150000,'4ème A':175000,'3ème A':175000,'2nde A':200000,'1ère D':220000,'Terminale D':240000,'Terminale C':240000};
  const fraisDus = fraisClasses[eleve?.classe] || 180000;
  const totalPaye = db.prepare('SELECT SUM(montant) as total FROM paiements WHERE eleve_id = ? AND statut = ?').get(eleve_id, 'valide')?.total || 0;
  const pct = Math.min(100, Math.round(((totalPaye + montant) / fraisDus) * 100));
  db.prepare('UPDATE utilisateurs SET pct_paiement = ? WHERE id = ?').run(pct, eleve_id);

  addLog(`Paiement reçu : ${montant.toLocaleString()} FCFA — ${eleve?.prenom} ${eleve?.nom}`, 'var(--green)');
  res.status(201).json({ id, montant, mode, reference });
});

// ════════════════════════════════════════════════════════
//  ROUTES — ABSENCES
// ════════════════════════════════════════════════════════

app.get('/api/absences', authMiddleware, (req, res) => {
  const { eleve_id, ecole_id } = req.query;
  let q = `
    SELECT a.*, u.nom, u.prenom, u.classe
    FROM absences a
    JOIN utilisateurs u ON a.eleve_id = u.id
    WHERE 1=1
  `;
  const params = [];
  if (eleve_id) { q += ' AND a.eleve_id = ?'; params.push(eleve_id); }
  if (req.user.role === 'admin_ecole') { q += ' AND a.ecole_id = ?'; params.push(req.user.ecole_id); }
  else if (ecole_id) { q += ' AND a.ecole_id = ?'; params.push(ecole_id); }
  if (req.user.role === 'eleve') { q += ' AND a.eleve_id = ?'; params.push(req.user.id); }
  q += ' ORDER BY a.date_abs DESC';
  res.json(db.prepare(q).all(...params));
});

app.post('/api/absences', authMiddleware, requireRole('enseignant', 'admin_ecole', 'super_admin'), (req, res) => {
  const { eleve_id, date_abs, motif, justifiee } = req.body;
  if (!eleve_id || !date_abs) return res.status(400).json({ error: 'Champs requis' });
  const ecoleId = req.user.ecole_id;
  const id = 'ABS-' + Date.now();
  db.prepare('INSERT INTO absences (id,ecole_id,eleve_id,date_abs,motif,justifiee) VALUES (?,?,?,?,?,?)').run(id, ecoleId, eleve_id, date_abs, motif || null, justifiee ? 1 : 0);
  res.status(201).json({ id });
});

// ════════════════════════════════════════════════════════
//  ROUTES — ACTUALITÉS
// ════════════════════════════════════════════════════════

app.get('/api/actualites', authMiddleware, (req, res) => {
  const ecoleId = req.user.ecole_id || req.query.ecole_id;
  let q = 'SELECT * FROM actualites WHERE 1=1';
  const params = [];
  if (ecoleId) { q += ' AND (ecole_id = ? OR ecole_id IS NULL)'; params.push(ecoleId); }
  q += ' ORDER BY date_actu DESC';
  res.json(db.prepare(q).all(...params));
});

app.post('/api/actualites', authMiddleware, requireRole('super_admin', 'admin_ecole'), (req, res) => {
  const { titre, contenu, couleur, date_actu } = req.body;
  if (!titre) return res.status(400).json({ error: 'Titre requis' });
  const ecoleId = req.user.role === 'admin_ecole' ? req.user.ecole_id : null;
  const id = 'ACT-' + Date.now();
  db.prepare('INSERT INTO actualites (id,ecole_id,titre,contenu,couleur,date_actu) VALUES (?,?,?,?,?,?)').run(id, ecoleId, titre, contenu || null, couleur || 'var(--gold)', date_actu || new Date().toLocaleDateString('fr-FR'));
  res.status(201).json({ id, titre });
});

app.delete('/api/actualites/:id', authMiddleware, requireRole('super_admin', 'admin_ecole'), (req, res) => {
  db.prepare('DELETE FROM actualites WHERE id = ?').run(req.params.id);
  res.json({ success: true });
});

// ════════════════════════════════════════════════════════
//  ROUTES — RESSOURCES PÉDAGOGIQUES
// ════════════════════════════════════════════════════════

app.get('/api/ressources', authMiddleware, (req, res) => {
  const { type, dest } = req.query;
  let q = "SELECT * FROM ressources WHERE actif = 1";
  const params = [];
  if (type) { q += ' AND type = ?'; params.push(type); }
  if (req.user.role === 'eleve') { q += " AND (destinataire = 'tous' OR destinataire = 'eleves')"; }
  else if (req.user.role === 'enseignant') { q += " AND (destinataire = 'tous' OR destinataire = 'enseignants')"; }
  if (dest && req.user.role === 'super_admin') { q += ' AND destinataire = ?'; params.push(dest); }
  q += ' ORDER BY date_pub DESC';
  res.json(db.prepare(q).all(...params));
});

app.post('/api/ressources', authMiddleware, requireRole('super_admin'), (req, res) => {
  const { titre, type, matiere, niveau, destinataire, description, fichier, taille } = req.body;
  if (!titre) return res.status(400).json({ error: 'Titre requis' });
  const id = 'RES-' + Date.now();
  db.prepare('INSERT INTO ressources (id,titre,type,matiere,niveau,destinataire,description,fichier,taille) VALUES (?,?,?,?,?,?,?,?,?)').run(id, titre, type, matiere, niveau, destinataire || 'tous', description || null, fichier || null, taille || null);
  addLog(`Ressource publiée : "${titre}"`, 'var(--blue)');
  res.status(201).json({ id, titre });
});

app.delete('/api/ressources/:id', authMiddleware, requireRole('super_admin'), (req, res) => {
  db.prepare('UPDATE ressources SET actif = 0 WHERE id = ?').run(req.params.id);
  res.json({ success: true });
});

// PATCH /api/ressources/:id/download — Incrémenter téléchargements
app.patch('/api/ressources/:id/download', authMiddleware, (req, res) => {
  db.prepare('UPDATE ressources SET telechargements = telechargements + 1 WHERE id = ?').run(req.params.id);
  res.json({ success: true });
});

// ════════════════════════════════════════════════════════
//  ROUTES — ABONNEMENTS
// ════════════════════════════════════════════════════════

app.get('/api/abonnements', authMiddleware, requireRole('super_admin'), (req, res) => {
  const abos = db.prepare(`
    SELECT a.*, e.nom as ecole_nom
    FROM abonnements a
    JOIN ecoles e ON a.ecole_id = e.id
    ORDER BY a.created_at DESC
  `).all();
  res.json(abos);
});

app.post('/api/abonnements', authMiddleware, requireRole('super_admin'), (req, res) => {
  const { ecole_id, formule, date_debut, date_fin, montant, mode_paiement, reference } = req.body;
  if (!ecole_id || !formule || !date_debut) return res.status(400).json({ error: 'Champs requis' });
  const id = 'ABO-' + Date.now();
  db.prepare('INSERT INTO abonnements (id,ecole_id,formule,date_debut,date_fin,montant,mode_paiement,reference) VALUES (?,?,?,?,?,?,?,?)').run(id, ecole_id, formule, date_debut, date_fin || null, montant || null, mode_paiement || null, reference || null);
  const ecole = db.prepare('SELECT nom FROM ecoles WHERE id = ?').get(ecole_id);
  addLog(`Abonnement ${formule} activé : ${ecole?.nom}`, 'var(--purple)');
  res.status(201).json({ id });
});

// ════════════════════════════════════════════════════════
//  ROUTES — LOGS
// ════════════════════════════════════════════════════════

app.get('/api/logs', authMiddleware, requireRole('super_admin', 'admin_ecole'), (req, res) => {
  const limit = parseInt(req.query.limit) || 50;
  const logs = db.prepare('SELECT * FROM logs ORDER BY id DESC LIMIT ?').all(limit);
  res.json(logs);
});

// ════════════════════════════════════════════════════════
//  ROUTES — STATISTIQUES
// ════════════════════════════════════════════════════════

app.get('/api/stats/global', authMiddleware, requireRole('super_admin'), (req, res) => {
  const nb_ecoles    = db.prepare("SELECT COUNT(*) as c FROM ecoles WHERE statut = 'actif'").get().c;
  const nb_eleves    = db.prepare("SELECT COUNT(*) as c FROM utilisateurs WHERE role = 'eleve' AND actif = 1").get().c;
  const nb_enseignants = db.prepare("SELECT COUNT(*) as c FROM utilisateurs WHERE role = 'enseignant' AND actif = 1").get().c;
  const nb_notes     = db.prepare("SELECT COUNT(*) as c FROM notes").get().c;
  const nb_ressources = db.prepare("SELECT COUNT(*) as c FROM ressources WHERE actif = 1").get().c;
  const total_dl     = db.prepare("SELECT SUM(telechargements) as total FROM ressources WHERE actif = 1").get().total || 0;
  res.json({ nb_ecoles, nb_eleves, nb_enseignants, nb_notes, nb_ressources, total_dl });
});

app.get('/api/stats/ecole', authMiddleware, requireRole('admin_ecole'), (req, res) => {
  const ecoleId = req.user.ecole_id;
  const nb_eleves    = db.prepare("SELECT COUNT(*) as c FROM utilisateurs WHERE ecole_id = ? AND role = 'eleve' AND actif = 1").get(ecoleId).c;
  const nb_enseignants = db.prepare("SELECT COUNT(*) as c FROM utilisateurs WHERE ecole_id = ? AND role = 'enseignant' AND actif = 1").get(ecoleId).c;
  const nb_classes   = db.prepare("SELECT COUNT(*) as c FROM classes WHERE ecole_id = ?").get(ecoleId).c;
  const nb_notes     = db.prepare("SELECT COUNT(*) as c FROM notes WHERE ecole_id = ?").get(ecoleId).c;
  const moy_generale = db.prepare("SELECT AVG(note) as moy FROM notes WHERE ecole_id = ?").get(ecoleId)?.moy;
  res.json({ nb_eleves, nb_enseignants, nb_classes, nb_notes, moy_generale: moy_generale ? moy_generale.toFixed(2) : null });
});

// ════════════════════════════════════════════════════════
//  ROUTE — Servir le frontend
// ════════════════════════════════════════════════════════
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, '../frontend/index.html'));
});

// ════════════════════════════════════════════════════════
//  DÉMARRAGE
// ════════════════════════════════════════════════════════
initDB();
seedDB();

app.listen(PORT, () => {
  console.log(`
  ╔════════════════════════════════════╗
  ║  🎓 EduNexus API — Démarré !       ║
  ║  http://localhost:${PORT}             ║
  ╚════════════════════════════════════╝

  📁 Base de données : edunexus.db
  🔑 Super Admin code : NEXUS-MASTER-2026

  Routes principales :
    POST   /api/auth/login
    GET    /api/ecoles
    GET    /api/utilisateurs
    GET    /api/notes
    POST   /api/notes
    GET    /api/notes/bulletin/:eleve_id/:trimestre
    GET    /api/paiements
    GET    /api/ressources
    GET    /api/stats/global
  `);
});

module.exports = app;
