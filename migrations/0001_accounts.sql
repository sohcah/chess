CREATE TABLE users (
  id INTEGER PRIMARY KEY,
  username TEXT NOT NULL UNIQUE COLLATE NOCASE,
  created_at INTEGER NOT NULL
);

CREATE TABLE passkeys (
  id TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  public_key TEXT NOT NULL,
  counter INTEGER NOT NULL,
  transports TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX passkeys_by_user ON passkeys (user_id);

-- Passkey requests waiting for an answer. Each is used once.
CREATE TABLE challenges (
  challenge TEXT PRIMARY KEY,
  purpose TEXT NOT NULL CHECK (purpose IN ('sign-in', 'sign-up', 'add')),
  username TEXT,
  user_id INTEGER REFERENCES users (id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
);

-- For someone who has lost their passkey. Made with "yarn recovery-code".
CREATE TABLE recovery_codes (
  code_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
);

CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
);
CREATE INDEX sessions_by_user ON sessions (user_id);

-- Ids are made in the browser, so sending the same game twice is harmless.
CREATE TABLE games (
  user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  played_at INTEGER NOT NULL,
  side TEXT NOT NULL CHECK (side IN ('white', 'black')),
  target TEXT,
  completed INTEGER NOT NULL,
  reached TEXT,
  score INTEGER NOT NULL,
  finished INTEGER NOT NULL,
  moves TEXT NOT NULL,
  mistakes TEXT NOT NULL,
  PRIMARY KEY (user_id, id)
);
CREATE INDEX games_by_date ON games (user_id, played_at);

CREATE TABLE recap (
  user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  added_at INTEGER NOT NULL,
  side TEXT NOT NULL CHECK (side IN ('white', 'black')),
  target TEXT,
  reached TEXT,
  score INTEGER NOT NULL,
  moves TEXT NOT NULL,
  PRIMARY KEY (user_id, id)
);
