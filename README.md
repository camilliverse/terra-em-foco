# Terra em Foco

Requer Node.js 22.13 ou superior.

    npm install
    cp .env.example .env
    npm run seed     # cria a conta demonstrativa e mostra a senha gerada
    npm start        # http://localhost:3000
    npm test

Sem internet, use `DEMO_MODE=1` no `.env`: todos os números passam a ser sintéticos e rotulados "Demonstração".
As migrações em `migrations/` são aplicadas automaticamente na inicialização.

## Fontes (nenhuma exige chave)
- Open-Meteo: busca, ERA5, previsão. O plano gratuito é só para uso não comercial (CC BY 4.0).
- NOAA CPC: índice RONI. NASA GISS: GISTEMP v4.
- Mapa: blocos do OpenStreetMap, sujeitos à política de uso; contrate um provedor se houver tráfego alto.

## Antes de publicar
- Servir por HTTPS, definir `NODE_ENV=production` e `APP_ORIGIN` com o endereço público.
- Atrás de proxy, o limite de tentativas enxerga o IP do proxy: aplique o limite também no proxy.
- Limites e cache ficam em memória (uma instância). SQLite precisa de disco persistente e backup.
- Não implementado: verificação de e-mail, recuperação e troca de senha (exigem um serviço de e-mail).
- Publicar política de privacidade (LGPD).
