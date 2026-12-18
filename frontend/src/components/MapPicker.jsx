import { useEffect, useState } from 'react';
import { MapContainer, TileLayer, Marker, useMap, useMapEvents } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import markerIcon from 'leaflet/dist/images/marker-icon.png';
import markerIcon2x from 'leaflet/dist/images/marker-icon-2x.png';
import markerShadow from 'leaflet/dist/images/marker-shadow.png';

// Vite needs the marker images imported like this, otherwise the pin is invisible
L.Icon.Default.mergeOptions({
  iconUrl: markerIcon,
  iconRetinaUrl: markerIcon2x,
  shadowUrl: markerShadow,
});

const DEFAULT_CENTER = [13.0827, 80.2707]; // Chennai
const NOMINATIM = 'https://nominatim.openstreetmap.org';

// moves the map when the position changes
function FlyTo({ position }) {
  const map = useMap();
  useEffect(() => {
    if (position) map.flyTo(position, Math.max(map.getZoom(), 16));
  }, [position, map]);
  return null;
}

// click on the map = drop the pin there
function ClickToPick({ onPick }) {
  useMapEvents({ click: (e) => onPick([e.latlng.lat, e.latlng.lng]) });
  return null;
}

// onPick({ address, lat, lng }) is called every time the pin moves
export default function MapPicker({ onPick }) {
  const [position, setPosition] = useState(null);
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('');

  // lat/lng -> readable address (OpenStreetMap, free, no API key)
  const choose = async (pos) => {
    setPosition(pos);
    setStatus('Finding address...');
    try {
      const res = await fetch(`${NOMINATIM}/reverse?format=jsonv2&lat=${pos[0]}&lon=${pos[1]}`);
      const data = await res.json();
      onPick({ address: data.display_name || `${pos[0].toFixed(5)}, ${pos[1].toFixed(5)}`, lat: pos[0], lng: pos[1] });
      setStatus('Address filled from the map. You can edit it below.');
    } catch {
      onPick({ address: `${pos[0].toFixed(5)}, ${pos[1].toFixed(5)}`, lat: pos[0], lng: pos[1] });
      setStatus('Could not get the street name. Please type the address below.');
    }
  };

  // search box: place name -> pin on the map
  const search = async () => {
    if (!query.trim()) return;
    setStatus('Searching...');
    try {
      const res = await fetch(`${NOMINATIM}/search?format=jsonv2&limit=1&q=${encodeURIComponent(query)}`);
      const data = await res.json();
      if (data.length === 0) return setStatus('Place not found. Try a different name.');
      choose([parseFloat(data[0].lat), parseFloat(data[0].lon)]);
    } catch {
      setStatus('Search failed. Check your internet connection.');
    }
  };

  // browser location
  const useMyLocation = () => {
    if (!navigator.geolocation) return setStatus('Your browser does not support location.');
    setStatus('Getting your location...');
    navigator.geolocation.getCurrentPosition(
      (p) => choose([p.coords.latitude, p.coords.longitude]),
      () => setStatus('Location permission denied. Click on the map instead.')
    );
  };

  return (
    <div className='map-picker'>
      <div className='map-search'>
        <input
          placeholder='Search area, street or landmark'
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); search(); } }}
        />
        <button type='button' className='btn' onClick={search}>Search</button>
      </div>
      <button type='button' className='btn btn-outline btn-block' onClick={useMyLocation}>
        📍 Use my current location
      </button>

      <MapContainer center={DEFAULT_CENTER} zoom={12} className='map-box'>
        <TileLayer
          attribution='&copy; OpenStreetMap contributors'
          url='https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png'
        />
        <ClickToPick onPick={choose} />
        {position && (
          <>
            <FlyTo position={position} />
            <Marker
              position={position}
              draggable
              eventHandlers={{
                dragend: (e) => {
                  const p = e.target.getLatLng();
                  choose([p.lat, p.lng]);
                },
              }}
            />
          </>
        )}
      </MapContainer>
      <p className='map-hint'>{status || 'Click on the map to set your delivery location. Drag the pin to adjust.'}</p>
    </div>
  );
}
