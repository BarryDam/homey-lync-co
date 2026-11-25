# Lynk & Co for Homey

This Homey SDK 3 app connects a Lynk & Co account and adds each active vehicle as a device.
It exposes battery charge, electric range, fuel level, odometer, cabin temperature, pre-climate
status and door lock state. Homey can lock/unlock the vehicle and start or stop pre-climate;
Flow cards can also refresh vehicle data.

## Charging Flow cards

- **De auto begint met laden** fires when the reported charger state changes to charging.
- **De auto is volledig opgeladen** fires when charging stops and the reported battery level is
  100% or higher.
- **De auto stopte met laden voordat de accu vol was** fires when charging stops below 100%.

Charging is checked every five minutes, so triggers can be delayed by up to one polling interval.
The first observed charger state is used as a baseline and does not trigger a Flow.

## Pairing

Add a Lynk & Co device in Homey, open the login link, complete the Lynk & Co sign-in and
verification, then paste the full redirect URL from the browser address bar into the pairing
form. The app exchanges the one-time authorization code and stores refresh tokens in Homey's
app settings. It does not collect or store the account password.

## Development

```sh
npm install
npm run build
```

The app checks vehicle data every five minutes so charging-state Flow triggers can respond
promptly. This increases API requests compared to the source integration's two-hour interval.
Use the “Refresh vehicle data” Flow card for an immediate update.

## Compatibility notice

This app uses the same undocumented Lynk & Co cloud endpoints as the source Home Assistant
integration. Lynk & Co may change or disable these endpoints without notice. The source project
also warns that remote engine start may be removed; this Homey app does not expose engine start.
