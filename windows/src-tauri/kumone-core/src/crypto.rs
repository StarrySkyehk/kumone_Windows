//! Request encryption (eapi): AES-128-ECB with PKCS7 padding over
//! `apiPath + "-36cd479b6b5-" + payload + "-36cd479b6b5-" + md5`, uppercase hex output.
//! Faithfully mirrors `Sources/Kumone/Core/API/RequestCrypto.swift`.

use aes::cipher::{generic_array::GenericArray, BlockEncrypt, KeyInit};
use aes::Aes128;

const EAPI_KEY: &[u8; 16] = b"e82ckenh8dichen8";
const DELIMITER: &str = "-36cd479b6b5-";

/// Encrypts a JSON payload for an `/eapi/...` endpoint.
/// `api_path` should be the internal path, e.g. `"/api/song/enhance/player/url/v1"`.
pub fn eapi_params(api_path: &str, payload_json: &str) -> String {
    let message = format!("nobody{api_path}use{payload_json}md5forencrypt");
    let digest = format!("{:x}", md5::compute(message.as_bytes()));
    let plain = format!("{api_path}{DELIMITER}{payload_json}{DELIMITER}{digest}");
    let encrypted = aes128_ecb_pkcs7_encrypt(plain.as_bytes(), EAPI_KEY);
    hex::encode_upper(encrypted)
}

pub fn aes128_ecb_pkcs7_encrypt(data: &[u8], key: &[u8; 16]) -> Vec<u8> {
    let cipher = Aes128::new(GenericArray::from_slice(key));
    let block_size = 16;
    let pad_len = block_size - (data.len() % block_size);
    let mut buffer = Vec::with_capacity(data.len() + pad_len);
    buffer.extend_from_slice(data);
    buffer.resize(data.len() + pad_len, pad_len as u8);

    for chunk in buffer.chunks_exact_mut(block_size) {
        let block = GenericArray::from_mut_slice(chunk);
        cipher.encrypt_block(block);
    }
    buffer
}

#[cfg(test)]
mod tests {
    use super::*;
    use aes::cipher::BlockDecrypt;

    fn aes128_ecb_pkcs7_decrypt(data: &[u8], key: &[u8; 16]) -> Vec<u8> {
        let cipher = Aes128::new(GenericArray::from_slice(key));
        let mut buf = data.to_vec();
        for chunk in buf.chunks_exact_mut(16) {
            let block = GenericArray::from_mut_slice(chunk);
            cipher.decrypt_block(block);
        }
        let pad = *buf.last().unwrap() as usize;
        buf.truncate(buf.len() - pad);
        buf
    }

    #[test]
    fn eapi_roundtrip_matches_spec() {
        let api_path = "/api/v3/song/detail";
        let payload = r#"{"c":"[{\"id\":186016}]"}"#;
        let params = eapi_params(api_path, payload);
        assert!(params.chars().all(|c| c.is_ascii_hexdigit() && !c.is_ascii_lowercase()));

        let raw = hex::decode(&params).unwrap();
        let decrypted = String::from_utf8(aes128_ecb_pkcs7_decrypt(&raw, EAPI_KEY)).unwrap();
        let expected_md5 = format!("{:x}", md5::compute(format!("nobody{api_path}use{payload}md5forencrypt")));
        assert_eq!(decrypted, format!("{api_path}{DELIMITER}{payload}{DELIMITER}{expected_md5}"));
    }
}
