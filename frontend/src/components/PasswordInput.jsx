import { useState } from 'react';

// Password box with a show / hide eye button
export default function PasswordInput({ value, onChange, placeholder = 'Password', autoComplete, required = true, name }) {
  const [show, setShow] = useState(false);
  return (
    <div className='pw-wrap'>
      <input type={show ? 'text' : 'password'} name={name} placeholder={placeholder} value={value}
             onChange={onChange} autoComplete={autoComplete} required={required} />
      <button type='button' className='pw-eye' onClick={() => setShow(!show)}
              aria-label={show ? 'Hide password' : 'Show password'} title={show ? 'Hide password' : 'Show password'}>
        {show ? (
          <svg viewBox='0 0 24 24' width='20' height='20' fill='none' stroke='currentColor' strokeWidth='2' strokeLinecap='round' strokeLinejoin='round'>
            <path d='M17.94 17.94A10.9 10.9 0 0 1 12 20C5 20 1 12 1 12a18.5 18.5 0 0 1 5.06-5.94M9.9 4.24A10.9 10.9 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19M14.12 14.12a3 3 0 1 1-4.24-4.24' />
            <line x1='1' y1='1' x2='23' y2='23' />
          </svg>
        ) : (
          <svg viewBox='0 0 24 24' width='20' height='20' fill='none' stroke='currentColor' strokeWidth='2' strokeLinecap='round' strokeLinejoin='round'>
            <path d='M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z' />
            <circle cx='12' cy='12' r='3' />
          </svg>
        )}
      </button>
    </div>
  );
}
