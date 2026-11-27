Lynk & Co for Homey

Connect your Lynk & Co account to Homey and monitor your vehicle as a Homey device.

FEATURES
- View battery percentage with a charging label while charging, plus electric range, fuel level, odometer and cabin temperature.
- Check the lock, doors, windows and other opening statuses.
- View the vehicle's location, coordinates and approximate address.
- Lock or unlock the vehicle, control pre-climate, flash the lights and sound the horn.
- Create Homey Flows for charging events and openings that are not closed.

PAIRING
Add a Lynk & Co device in Homey and follow the login link in a desktop browser. Complete
sign-in and verification, then paste the final msauth:// redirect URL or its authorization
code into the pairing form. The authorization code is temporary and should not be shared.

PRIVACY AND SECURITY
The app does not collect or store your account password. It stores refresh tokens in Homey's
app settings to keep the vehicle connected. Vehicle coordinates are sent to Lynk & Co's
geospatial service to look up an address.
Tokens are refreshed automatically while Lynk & Co accepts the refresh token. If the connection
is revoked, use the device's Repair option and sign in again with the account linked to that
vehicle.

The connected-car API hosts currently present an unverifiable TLS certificate chain.
Certificate verification is disabled only for five fixed vehicle API hosts; verification
remains enabled for login and token hosts. This carries a risk that vehicle API traffic could
be intercepted. Use the app only on a trusted network until Lynk & Co provides a valid
certificate chain.

COMPATIBILITY
This app uses undocumented Lynk & Co cloud endpoints. Lynk & Co may change or disable them
without notice. Available features depend on the vehicle and its cloud API support.
