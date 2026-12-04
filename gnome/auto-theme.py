#!/usr/bin/env -S python3 -I
"""Switch GNOME between light and dark style at sunrise and sunset.

Only switches when the sun crosses a boundary, so a manual change stays until
the next sunrise or sunset. `--status` prints today's times without changing anything.
"""
import datetime as dt
import math
import pathlib
import subprocess
import sys

CONF = pathlib.Path(__file__).with_name('auto-theme.conf')
STATE = pathlib.Path.home() / '.local/state/omarchy/auto-theme'


def config():
    values = {'LATITUDE': 51.2, 'LONGITUDE': 10.4}
    for line in CONF.read_text().splitlines():
        if '=' in line and not line.lstrip().startswith('#'):
            key, value = line.split('=', 1)
            values[key.strip()] = float(value)
    return values['LATITUDE'], values['LONGITUDE']


def sun_times(day, lat, lon):
    """Sunrise and sunset as aware local datetimes (NOAA approximation)."""
    n = day.timetuple().tm_yday
    gamma = 2 * math.pi / 365 * (n - 1)
    eqtime = 229.18 * (0.000075 + 0.001868 * math.cos(gamma) - 0.032077 * math.sin(gamma)
                       - 0.014615 * math.cos(2 * gamma) - 0.040849 * math.sin(2 * gamma))
    decl = (0.006918 - 0.399912 * math.cos(gamma) + 0.070257 * math.sin(gamma)
            - 0.006758 * math.cos(2 * gamma) + 0.000907 * math.sin(2 * gamma)
            - 0.002697 * math.cos(3 * gamma) + 0.00148 * math.sin(3 * gamma))
    zenith = math.radians(90.833)
    cos_ha = (math.cos(zenith) / (math.cos(math.radians(lat)) * math.cos(decl))
              - math.tan(math.radians(lat)) * math.tan(decl))
    ha = math.degrees(math.acos(max(-1.0, min(1.0, cos_ha))))
    midnight = dt.datetime.combine(day, dt.time(), tzinfo=dt.timezone.utc)
    rise = midnight + dt.timedelta(minutes=720 - 4 * (lon + ha) - eqtime)
    set_ = midnight + dt.timedelta(minutes=720 - 4 * (lon - ha) - eqtime)
    return rise.astimezone(), set_.astimezone()


def main():
    lat, lon = config()
    now = dt.datetime.now().astimezone()
    rise, sunset = sun_times(now.date(), lat, lon)
    wanted = 'light' if rise <= now < sunset else 'dark'
    if '--status' in sys.argv:
        print(f'sunrise {rise:%H:%M}, sunset {sunset:%H:%M}, now {wanted}')
        return
    STATE.parent.mkdir(parents=True, exist_ok=True)
    last = STATE.read_text().strip() if STATE.exists() else ''
    if wanted != last:
        scheme = 'prefer-light' if wanted == 'light' else 'prefer-dark'
        subprocess.run(['gsettings', 'set', 'org.gnome.desktop.interface', 'color-scheme', scheme],
                       check=True)
        STATE.write_text(wanted)


main()
