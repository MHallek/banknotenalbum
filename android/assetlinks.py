import json
import re
import sys

# The input is apksigner's successful --print-certs result, not the keystore.
digests = re.findall(r'^Signer #\d+ certificate SHA-256 digest: ([a-fA-F0-9]{64})\s*$', sys.stdin.read(), re.M)
if len(digests) != 1:
    sys.exit('Der Build muss genau ein Android-Signaturzertifikat haben.')
digest = digests[0].upper()
fingerprint = ':'.join(digest[i:i + 2] for i in range(0, len(digest), 2))
print(json.dumps([{
    'relation': ['delegate_permission/common.handle_all_urls'],
    'target': {
        'namespace': 'android_app',
        'package_name': 'io.github.mhallek.banknotenalbum',
        'sha256_cert_fingerprints': [fingerprint],
    },
}], indent=2))
