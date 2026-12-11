// IBM Cloud Object Storage (COS): envio e listagem das imagens de documentos.
const IBM = require("ibm-cos-sdk");
const { obrigatoria } = require("./config");

let cliente;

function cos() {
    if (!cliente) {
        let endpoint = obrigatoria("COS_ENDPOINT");
        if (!/^https?:\/\//.test(endpoint)) endpoint = `https://${endpoint}`;
        cliente = new IBM.S3({
            endpoint,
            apiKeyId: obrigatoria("COS_APIKEY"),
            serviceInstanceId: obrigatoria("COS_INSTANCE_ID"),
            ibmAuthEndpoint: "https://iam.cloud.ibm.com/identity/token",
            signatureVersion: "iam",
        });
    }
    return cliente;
}

async function enviarArquivo(chave, conteudo, contentType) {
    await cos()
        .putObject({
            Bucket: obrigatoria("COS_BUCKET"),
            Key: chave,
            Body: conteudo,
            ContentType: contentType || "application/octet-stream",
        })
        .promise();
    return chave;
}

async function listarArquivos() {
    const arquivos = [];
    let token;
    do {
        const resposta = await cos()
            .listObjectsV2({ Bucket: obrigatoria("COS_BUCKET"), ContinuationToken: token })
            .promise();
        for (const item of resposta.Contents || []) {
            arquivos.push({ arquivo: item.Key, tamanhoKB: +(item.Size / 1024).toFixed(1), modificadoEm: item.LastModified });
        }
        token = resposta.IsTruncated ? resposta.NextContinuationToken : undefined;
    } while (token);
    return arquivos;
}

async function baixarArquivo(chave) {
    const r = await cos().getObject({ Bucket: obrigatoria("COS_BUCKET"), Key: chave }).promise();
    return { conteudo: r.Body, contentType: r.ContentType };
}

/** Cria o bucket (classe Standard, na região do COS_ENDPOINT) se ainda não existir. Devolve true se criou. */
async function criarBucketSeNaoExistir() {
    const Bucket = obrigatoria("COS_BUCKET");
    try {
        await cos().headBucket({ Bucket }).promise();
        return false;
    } catch (e) {
        if (e.statusCode !== 404) throw e;
    }
    const regiao = (obrigatoria("COS_ENDPOINT").match(/s3\.([a-z0-9-]+)\.cloud-object-storage/) || [])[1] || "us-south";
    await cos().createBucket({ Bucket, CreateBucketConfiguration: { LocationConstraint: `${regiao}-standard` } }).promise();
    return true;
}

module.exports = { enviarArquivo, listarArquivos, baixarArquivo, criarBucketSeNaoExistir };
