# 🎓 EduNexus — Plateforme Scolaire Multi-Établissements

**Créé par Patrice Maho · SERVICE MP · 2026**  
Contact : servicemptech@gmail.com · +225 07 15 43 01 34

---

## 🏗️ Architecture

```
edunexus/
├── backend/
│   ├── server.js        ← API REST (Express + SQLite)
│   ├── package.json
│   └── edunexus.db      ← Base SQLite (créée au 1er démarrage)
└── frontend/
    └── index.html       ← Interface HTML/CSS/JS
```

---

## 🚀 Installation & Démarrage

### Prérequis
- **Node.js** v18+ (https://nodejs.org)
- **npm** (inclus avec Node.js)

### Étapes

```bash
# 1. Aller dans le dossier backend
cd edunexus/backend

# 2. Installer les dépendances
npm install

# 3. Démarrer le serveur
npm start
```

Le serveur démarre sur **http://localhost:3001**

Ouvrir **http://localhost:3001** dans le navigateur → EduNexus est prêt !

---

## 🔑 Codes d'accès de démonstration

| Rôle | Code | Description |
|------|------|-------------|
| **Super Admin** | `NEXUS-MASTER-2026` | Accès total |
| **Admin École (LPE)** | `ADM-LPE-9482` | Lycée Privé d'Excellence |
| **Admin École (CSM)** | `ADM-CSM-7731` | Collège Saint-Michel |
| **Enseignant Maths** | `ENS-LPE-4821` | Ibrahim Konaté |
| **Enseignant Français** | `ENS-LPE-3360` | Mariama Diallo |
| **Élève** | `ELV-LPE-0001` | Konan Diallo – Terminale D |
| **Élève** | `ELV-LPE-0002` | Awa Koné – 4ème A |

---

## 📡 API REST — Endpoints

### Authentification
```
POST   /api/auth/login        { code } → { token, user, ecole }
```

### Écoles (Super Admin)
```
GET    /api/ecoles
POST   /api/ecoles            { nom, type, pays, ville, telephone, email }
PATCH  /api/ecoles/:id/statut (toggle actif/suspendu)
```

### Utilisateurs
```
GET    /api/utilisateurs      ?role=eleve&ecole_id=ECO-001
POST   /api/utilisateurs      { prenom, nom, role, ecole_id, ... }
PATCH  /api/utilisateurs/:id/actif
DELETE /api/utilisateurs/:id
```

### Notes
```
GET    /api/notes             ?eleve_id=&trimestre=T2
POST   /api/notes             { eleve_id, matiere_id, trimestre, type_eval, note }
POST   /api/notes/bulk        { notes: [{eleve_id, note}], matiere_id, trimestre, ... }
GET    /api/notes/bulletin/:eleve_id/:trimestre
```

### Paiements
```
GET    /api/paiements
POST   /api/paiements         { eleve_id, montant, mode, reference }
```

### Ressources pédagogiques
```
GET    /api/ressources
POST   /api/ressources        (Super Admin)
DELETE /api/ressources/:id
PATCH  /api/ressources/:id/download
```

### Stats
```
GET    /api/stats/global      (Super Admin)
GET    /api/stats/ecole       (Admin École)
GET    /api/logs
```

---

## 🔐 Sécurité

- **JWT** : Tous les endpoints protégés requièrent `Authorization: Bearer <token>`
- **Rôles** : Chaque route vérifie le rôle (super_admin > admin_ecole > enseignant > eleve)
- **Isolation** : Un admin école ne peut accéder qu'aux données de son école
- **Token** : Expire après 12h

---

## 🗄️ Base de données (SQLite)

Tables créées automatiquement au premier démarrage :

| Table | Description |
|-------|-------------|
| `ecoles` | Établissements scolaires |
| `utilisateurs` | Tous les comptes (tous rôles) |
| `classes` | Classes par école |
| `matieres` | Matières par école |
| `notes` | Notes des élèves |
| `paiements` | Paiements de scolarité |
| `absences` | Absences |
| `actualites` | Annonces/actualités |
| `ressources` | Ressources pédagogiques |
| `abonnements` | Abonnements des écoles |
| `logs` | Journal d'activité |

---

## 🌍 Déploiement en production

### Option 1 : VPS Linux
```bash
# Installer PM2 pour garder le serveur actif
npm install -g pm2
pm2 start server.js --name edunexus
pm2 save
pm2 startup

# Configurer Nginx en reverse proxy
# → Pointer /api vers localhost:3001
```

### Option 2 : Variables d'environnement
```bash
PORT=3001 JWT_SECRET=votre_secret_securise node server.js
```

### Option 3 : Railway / Render / Fly.io
Déployer directement le dossier `backend/` avec les env vars PORT et JWT_SECRET.

---

## 📝 Notes de développement

- La base SQLite est seeded automatiquement avec les données de démonstration au premier démarrage
- Les "emails" sont simulés (console.log) — intégrer SendGrid ou Mailgun pour la prod
- Le stockage de fichiers (ressources) est simulé — intégrer S3/Cloudinary pour la prod
- Pour PostgreSQL en prod, remplacer `better-sqlite3` par `pg` et adapter les queries
