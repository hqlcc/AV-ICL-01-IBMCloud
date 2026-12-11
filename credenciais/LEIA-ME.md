# Pasta de credenciais (NÃO vai para o GitHub)

Cole aqui, cada um em seu arquivo, o JSON das credenciais copiado do console da IBM Cloud:

| Arquivo         | De onde copiar                                                        |
|-----------------|-----------------------------------------------------------------------|
| `cloudant.json` | Cloudant → *Service credentials* → credencial → botão de copiar       |
| `db2.json`      | Db2 → *Service credentials* → credencial → botão de copiar            |
| `cos.json`      | Cloud Object Storage → *Service credentials* → credencial (com HMAC)  |

Depois rode `npm run credenciais` para gerar/atualizar o arquivo `.env`.

Tudo nesta pasta (exceto este LEIA-ME) é ignorado pelo git.
