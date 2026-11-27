# Lynk & Co for Homey

This Homey SDK 3 app connects a Lynk & Co account and adds each active vehicle as a device.
It exposes battery charge and percentage, current charging status, electric range, fuel level,
odometer, cabin temperature, pre-climate status, door lock state, opening status, and vehicle
location. Homey can lock/unlock the vehicle, start or stop pre-climate, and use the horn and lights.
The battery indicator shows “Aan het opladen” next to the percentage only while the vehicle is charging.

Share beta feedback in the [Homey Community topic](https://community.homey.app/t/app-lynk-co-for-homey-beta-testers-wanted/162746).
For support or to report a bug, use the [GitHub issue tracker](https://github.com/BarryDam/homey-lync-co/issues).

## Charging Flow cards

- **De auto begint met laden** fires when the reported charger state changes to charging.
- **De auto is volledig opgeladen** fires when charging stops and the reported battery level is
  100% or higher.
- **De auto stopte met laden voordat de accu vol was** fires when charging stops below 100%.

Charging is checked every five minutes, so triggers can be delayed by up to one polling interval.
The first observed charger state is used as a baseline and does not trigger a Flow.

## Remote controls and openings

Open the Lynk & Co device controls and press **Voorverwarming starten** to start pre-climate
without a Flow. The button is also added to already paired vehicles when the app is updated.
To stop pre-climate early, use the existing **Voorverwarming stoppen** Flow action.

The device maintenance actions and Flow actions can start/stop flashing lights or the horn, and
can start the combined horn-and-flash command. The device status reports which openings are open.
Unknown values are shown separately and are never treated as closed.

If Lynk & Co returns HTTP 403, **driver lookup failed** means it refused the driver list and
no command was sent. **Remote command failed** means the lookup succeeded but Lynk & Co
refused the command. Include the request ID if shown when reporting an issue, but never share
tokens or login codes.

The **Deuren en ramen zijn niet allemaal gesloten** Flow condition returns true when an opening
is reported open or its status is unknown. The **Toon niet-gesloten onderdelen** Advanced Flow
action provides a `Niet-gesloten onderdelen` text token listing open and unknown parts.

The device shows the vehicle's reverse-geocoded address, latitude and longitude, plus whether
coordinates are currently available. Location is read from the vehicle record and refreshed with
vehicle data; the address lookup is skipped when the rounded coordinates have not changed.
Coordinates are sent to Lynk & Co's geospatial service to resolve the readable address.

## Pairing

Add a Lynk & Co device in Homey and open the login link in a desktop browser. Complete the
Lynk & Co sign-in and verification. The final redirect uses the `msauth://` mobile-app scheme,
so the browser may report that it cannot open the link; this is expected. Paste the full
`msauth://` URL, or only the value after `code=`, into the pairing form. Do not paste the
original `https://login.lynkco.com/` login URL.

If the `msauth://` URL is not visible in the address bar, open browser developer tools
(Chrome/Edge on Mac: `Cmd+Option+I`), select **Network**, enable **Preserve log**, and complete
the final verification step again. Copy the URL of the `msauth://` request. Do not share this
URL or authorization code; it is temporary and sensitive. The app exchanges the one-time
authorization code and stores refresh tokens in Homey's app settings. It does not collect or
store the account password.
Tokens are refreshed automatically while Lynk & Co accepts the refresh token. If the connection
is revoked, use the device's **Repair** option and sign in again with the account linked to that
vehicle.

The connected-car API hosts currently present an unverifiable TLS certificate chain. To allow
pairing, vehicle requests and address lookup, certificate verification is temporarily disabled
only for those five fixed API hosts; it remains enabled for the login and token hosts. This permits a
man-in-the-middle to intercept vehicle API tokens. Use this app only on a trusted network, and
restore certificate verification once Lynk & Co provides a valid certificate chain.

## Development

```sh
npm install
npm run build
```

Keep the [app icon](assets/icon.svg) and [driver icon](drivers/lynkco/assets/icon.svg)
transparent around the logo. Homey uses SVG icons as masks, so an opaque background appears
as a solid square on Flow cards.

The app checks vehicle data every five minutes so charging-state Flow triggers can respond
promptly. This increases API requests compared to the source integration's two-hour interval.
Use the “Refresh vehicle data” Flow card for an immediate update.

## Compatibility notice

This app uses the same undocumented Lynk & Co cloud endpoints as the [source Home Assistant
integration](https://github.com/TobiasLaross/Hass-Lynk-Co). Lynk & Co may change or disable these
endpoints without notice. The source project also warns that remote engine start may be removed;
this Homey app does not expose engine start.
