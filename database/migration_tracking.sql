UPDATE users 
SET password_hash = '$2b$10$mpdaYRN.5myR2AMPoEFheOUbgGdWsGuzxokwmts1dnc6WljSxQ0cu', 
    is_active = TRUE 
WHERE role = 'admin';