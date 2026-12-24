# Ground Control

`````````````````````````````````````````````````````````````````
///::---......```````````````````````````````` ``````````````````````````````````````...............
::::---.....```````````````````````````````` .-.-`-```..```````````````````````````````.............
:::---....````````````````````````.-.``--```.///////:/+/:/---....``````````````````````.............
::---....``````````````````````````://::/:..//////////+++++++++++:--..``````````````````............
:---...````````````````````````.///////////////////////+++++++++++ooo+:-```````````````````.........
---...``````````````````````.-////////////////////////+//+++++++++oooo/-.```````````````````........
--...````````````````````.-////////////////////////////+/++++++++oooooo++/.````````````````````.....
-...````````````````````-:/+//////////////////////////+++++++++++oooooooooo:````````````````````....
...````````````````````:++++///////////////////////////++++++++++ooooooooooo+-```````````````````...
..```````````````````-/+++++//////////////////////////+++++++++++ooooooooooooo:````````````````````.
.``````````````````./+++++++//////////////////////////+++++++++++oooooooooooooo/````````````````````
.`````````````````./+++++++++++////////////////////////+++++++++++oooooooooooooo.``````````````````.
``````````````````.+++++++++++/////////////////////////++++++++++++ooooooooooooo-```````````````````
```````````````````-++++++++++//////////////////////////++++++++++++oooooooooooo/```````````````````
````````````````````/++++//++//////////////////////////////://++/-++oooooooooooo:```````````````````
````````````````````-/+//////////////////////////////////:-.`../..++oooooooooooo-```````````````````
`````````````````````//+///////////::::::::::://///////////-.`````/++ooooooooooo:```````````````````
``````````````````  `:////////:-.````````````.://////////+++///:-``-://+oooooooo:```````````````````
``````````````````   -/////:.``            `-////////////+++++:-``````:+oooooooo-```````````````````
```````````````````  :++/:``             `-//////////////++/:.````````.+oooooooo.```````````````````
```````````````````` .++/.              .:////////////////-``   ```````.++ooooo+````````````````````
`````````````````````.++/`            `-///////////////:.`      ````````-+ooooo/````````````````````
`````````````````````.++:            `://////////////:.`         ````````/++ooo:````````````````````
`````````````````````.++-           `://///////////-.`            ```````-+++oo-````````````````````
`````````````````````-++.          `/////////////:`               ```````.+++oo.````````````````````
`````````````````````:++.         `:////////////.`  ````           ```````+++oo.````````````````````
`````````````````````/o+.``       `--:////////:``.--.````````      ```````++++o-````````````````````
`````````````````````/oo.```  `...:-::.-://///-://-``--:::://:-.` ````````++++o:````````````````````
`````````````````````/oo-`````.-``-.-:```://////-` `.`````--:/:::. ``````.++++o-````````````````````
`````````````````````:oo:``````---.--.-:://///:`      `````----:-` ``````-+++++`````````````````````
`````````````````````:oo+```````:++/:-://////-`         ``...-.``  ``````/+++++.````````````````````
``````````````````````:+o-`````:+/-``-//////.                     ```````+++++/`````````````````````
```````````````````````:+/````-:.` `-++++//.                      ``````.//+/+:`````````````````````
````````````````````````.+:````````-+++++:`                       `````````.::``````````````````````
`````````````````````````.:.``````.++++/-`                     `````````````/.``````````````````````
```````````````````````````:``````/+++/.   ..    .:.       ````````````````:/```````````````````````
```````````````````````````/`````.+++:`    ``    ```    `````````````````.:+-```````````````````````
```````````````````````````/-````/++-```             ````````````````-//++++````````````````````````
```````````````````````````/-````+o:````           `````````````````.++++++/````````````````````````
```````````````````````````/:```.++```````.--.``..``````````````````/+o++++:````````````````````````
```````````````````````````//```.o:````.://///:::/:::-.````````````-+++++++/````````````````````````
```````````````````````````+o-``-o-````..``.......````````````````-/+ooooo++````````````````````````
``````````````````````````-oo+.`:o.`````....`````````````````````::.+ooooo++.```````````````````````
`````````````````````````.+ooo+.:+.`````````......`````````````.:-``+ooooo+:-```````````````````````
`````````````````````````/ooooo-/+````````````````````````````--```.+oooooo/````````````````````````
````````````````````````/oooooo./+`````````````````````````````````.oooooo/+````````````````````````
```````````````````````:ooo++o+`/+`````````````````````````````````.oooo+/:`````````````````````````
``````````````````````.:+/:-//-`++`````````````````````````````````.oooo-`.`````````````````````````
....````````````````````````.```+/``````````````````````````````````+oo:````````````````````````````
.....``````````````````````````.+/``````````````````````````````````:+-`````````````````````````````
......`````````````````````````.+:````````````````````````````````````````````````````````````````..
.........``````````````````````-+:``````````````````````````````````````````````````````````````....
...........````````````````````-o-`````````````````````````````````````````````````````````````.....
.............``````````````````:o-```````````````````````````````````````````````````````````.......
...............````````````````:o-`````````````````````````````````````````````````````````.........
................```````````````/o.```````````````````````````````````````````````````````...........
....................``..```````/+.``````````````````````````````````````````````````.`..............
...........................````:/``````````````````````````````````````.``..........................
.............................`.//````````````````````````````````````...............................
----..........................`..``````````````````````````````.....................................
`````````````````````````````````````````````````````````````````

## Can you hear me, Major Tom?

Push notifications server for bitcoin wallets. Processes blocks & mempool in search of subscribed onchain addresses.
Built with typescript, expressjs, mariadb & [openapi](https://editor.swagger.io/?url=https://raw.githubusercontent.com/BlueWallet/GroundControl/master/openapi.yaml).

In memory of David Bowie

### Installation

```shell script
npm i
npm start
npm run worker-blockprocessor
npm run worker-processmempool
npm run worker-sender
```

Works well on Heroku (you'll need `JawsDB Maria` addon)

### Environment variables

Set them as env variables or put them into `.env` file in project root dir.

- `JAWSDB_MARIA_URL` for example `mysql://username:password@host:port/database`
- `BITCOIN_RPC` for example `http://username:password@host:8332`

Each way of delivering pushes is turned on by its own variables. Set at least one group; a notification for a
device whose group is not set is dropped. A group is set as a whole: with only some of its variables the server does not start.

Apple (APNS):

- `APNS_P8` hex encoded
- `APNS_P8_KID` issuer key which is "key ID" of your p8 file
- `APPLE_TEAM_ID` "team ID" of your developer account
- `APNS_TOPIC` for example `io.bluewallet.bluewallet`

Google (FCM):

- `GOOGLE_KEY_FILE` - json file with Google key for FCM, in hex
- `GOOGLE_PROJECT_ID` - acquired with the key file
- ~~`FCM_SERVER_KEY` hex encoded~~ deprecated (in favor of json key file) after FCM XMPP and HTTP legacy APIs was deprecated; the new one is HTTP v1 API; theres also a new uri to post payload

UnifiedPush:

- `VAPID_PRIVATE_KEY` - P-256 private key, base64url. Generate one with
  `node -e "const c=require('crypto').createECDH('prime256v1');c.generateKeys();console.log(c.getPrivateKey('base64url'))"`
- `VAPID_SUBJECT` - optional contact (`mailto:` or `https:` URL) that goes into the VAPID token; some push servers ask for it
- `UNIFIEDPUSH_ALLOW_PRIVATE` - optional. By default pushes go only to `https` endpoints on public addresses.
  Set it to `1` when your push server lives in your own network or speaks plain `http`

### Getting certificates

- outdated https://dev.to/jakubkoci/react-native-push-notifications-313i
- https://stackoverflow.com/questions/44631803/ios-swift-how-to-create-p8-file/67533665#67533665
- get P8 hex `xxd -p file.p8 | tr -d '\n'` (google key file as well)
- https://firebase.google.com/docs/cloud-messaging/migrate-v1

### Encrypted notifications

Without encryption Apple and Google see the amount, the address, the txid and the invoice memo of every notification.
A device can register an encryption key; from then on they see only its token, the time and a ciphertext
of constant length. GroundControl itself still knows the addresses and the content.

- The device sends `enc: { v: 1, p256dh, auth }` in `/setTokenConfiguration`: a P-256 public key (65 bytes,
  uncompressed) and a 16-byte auth secret, both base64url without padding. Malformed `enc` is answered with `400`,
  and so is an `os` other than `ios`, `android` or `unifiedpush` in a request that carries `enc`.
- A request whose key was taken is answered with `{ "encrypted": true }`. A server that predates encryption
  answers it with an empty body, so a device knows whether to expect ciphertexts.
- The key is set once per token. Sending the same key again is fine; a different key is answered with `409`
  and changes nothing. The key outlives a dead token and is never returned by the API. Apple and Google know
  the token too, so anything that would let a device replace its key would let them do the same.
- Messages are encrypted as in [RFC 8291](https://www.rfc-editor.org/rfc/rfc8291) (`aes128gcm`).
  The plaintext is JSON padded to 512 bytes: `v`, `type`, `ts` and whichever of `sat`, `address`, `txid`, `hash`, `memo`, `text`
  the notification has. Long `memo` and `text` are cut to fit.
- APNS gets a generic alert with `mutable-content` and the ciphertext in `enc`; FCM gets a data-only message
  with `enc`. The app decrypts and builds the text. `apns-collapse-id` is an HMAC of the txid.
- A token that has a key never gets its content in the clear. If encryption fails, it gets the same
  contentless message as with `redacted`.
- `redacted` is what a device asks for when it lost its key. Anyone can turn it on. For a token that has a key
  it can be turned off only in a request that carries the same `enc`; otherwise the answer is `403`.

### UnifiedPush

[UnifiedPush](https://unifiedpush.org) delivers notifications on Android without Google services, through
a push server of the user's choice. Together with your own GroundControl nothing depends on Apple or Google.

- The app gets an endpoint URL from its distributor and registers with `os: "unifiedpush"`,
  `token` set to the hex SHA-256 of that URL, plus `endpoint` and `enc` in `/setTokenConfiguration`.
  In all other calls it uses the same `token`. When the distributor issues a new endpoint, the app registers the new token.
- There is no unencrypted delivery: without a key the token is rejected (`400`), and what cannot be encrypted is not sent.
- The message is a Web Push request ([RFC 8030](https://www.rfc-editor.org/rfc/rfc8030)) with the same ciphertext as above,
  signed with VAPID ([RFC 8292](https://www.rfc-editor.org/rfc/rfc8292)). The app takes the public key from `vapid_public_key` in `/ping`.
- An endpoint that answers `404` or `410` loses its subscriptions. When an endpoint is unreachable or does not answer
  in 5 seconds, the message is lost, and messages for the same host are skipped for a minute so that it does not hold up the others.

The official BlueWallet builds accept APNS and FCM pushes only from the GroundControl run by BlueWallet,
so with your own server they can be reached only through UnifiedPush. Lightning notifications come from services
that report payments only to the BlueWallet server.

### License

MIT
