import { useEffect, useState } from 'react';

// File picker with a live preview. onChange(file) gives the newly chosen file (or null).
// `current` is the image that is already saved (shown until a new file is chosen).
export default function ImagePicker({ label, current, onChange }) {
  const [preview, setPreview] = useState(null);

  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  const pick = (e) => {
    const file = e.target.files[0] || null;
    setPreview(file ? URL.createObjectURL(file) : null);
    onChange(file);
  };

  const shown = preview || current;

  return (
    <div className='image-picker'>
      <label className='field-label'>{label}</label>
      <input type='file' accept='image/*' onChange={pick} />
      {shown && <img className='image-preview' src={shown} alt='preview' />}
    </div>
  );
}
