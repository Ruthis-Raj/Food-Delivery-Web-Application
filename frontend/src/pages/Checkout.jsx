import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import api, { DELIVERY_SLABS, errorText } from '../api';
import { useCart } from '../context/CartContext';
import MapPicker from '../components/MapPicker';
import BillModal from '../components/Bill';

// ---- the payment menu (left side), like Swiggy / Zomato ----
const METHODS = [
  { key: 'UPI', icon: '📲', name: 'UPI', hint: 'Google Pay, PhonePe, Paytm' },
  { key: 'CARD', icon: '💳', name: 'Credit / Debit Card', hint: 'Visa, Mastercard, RuPay' },
  { key: 'NETBANKING', icon: '🏦', name: 'Net Banking', hint: 'All major banks' },
  { key: 'WALLET', icon: '👛', name: 'Wallets', hint: 'Paytm, Amazon Pay...' },
  { key: 'COD', icon: '💵', name: 'Pay on Delivery', hint: 'Cash / UPI to the delivery partner' },
];

const UPI_APPS = [
  { id: 'GPAY', name: 'Google Pay', logo: 'G', color: '#4285f4', handle: 'okgpay' },
  { id: 'PHONEPE', name: 'PhonePe', logo: 'पे', color: '#5f259f', handle: 'ybl' },
  { id: 'PAYTM', name: 'Paytm', logo: 'P', color: '#00b9f1', handle: 'paytm' },
  { id: 'UPI', name: 'Other UPI app', logo: '₹', color: '#6b7280', handle: 'upi' },
];

const BANKS = ['State Bank of India', 'HDFC Bank', 'ICICI Bank', 'Axis Bank', 'Kotak Mahindra Bank',
  'Punjab National Bank', 'Bank of Baroda', 'Canara Bank', 'Indian Bank', 'Union Bank of India'];
const WALLETS = ['Paytm Wallet', 'Amazon Pay', 'PhonePe Wallet', 'Mobikwik', 'Freecharge'];

const UPI_REGEX = /^[\w.-]{2,}@[A-Za-z][A-Za-z0-9]{1,}$/;

function cardBrand(num) {
  if (/^4/.test(num)) return 'Visa';
  if (/^(5[1-5]|2[2-7])/.test(num)) return 'Mastercard';
  if (/^(60|65|81|82|508)/.test(num)) return 'RuPay';
  if (/^3[47]/.test(num)) return 'Amex';
  return '';
}

const formatCard = (v) => v.replace(/\D/g, '').slice(0, 19).replace(/(.{4})/g, '$1 ').trim();
const formatExpiry = (v) => {
  const d = v.replace(/\D/g, '').slice(0, 4);
  return d.length > 2 ? `${d.slice(0, 2)}/${d.slice(2)}` : d;
};

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

export default function Checkout() {
  const { cart, total, clearCart } = useCart();
  const navigate = useNavigate();

  // delivery
  const [address, setAddress] = useState('');
  const [coords, setCoords] = useState(null); // { lat, lng } from the map
  const [restaurantInfo, setRestaurantInfo] = useState(null);
  const [distanceKm, setDistanceKm] = useState('');
  const [phone, setPhone] = useState('');
  const [saved, setSaved] = useState([]);          // saved addresses from the profile
  const [saveAddr, setSaveAddr] = useState(false); // tick = also save this address for next time

  // bill from the server (delivery fee, coupon, CGST + SGST) - the same maths that is used for the real order
  const [bill, setBill] = useState(null);
  const [couponInput, setCouponInput] = useState('');
  const [coupon, setCoupon] = useState('');        // the applied code
  const [couponMsg, setCouponMsg] = useState({ text: '', ok: false });
  const [offers, setOffers] = useState([]);
  const [showBill, setShowBill] = useState(false);

  // payment
  const [method, setMethod] = useState('UPI');      // which tab is open
  const [upiApp, setUpiApp] = useState('GPAY');     // GPAY | PHONEPE | PAYTM | UPI
  const [upiId, setUpiId] = useState('');
  const [upiVerified, setUpiVerified] = useState(false);
  const [card, setCard] = useState({ number: '', expiry: '', cvv: '', name: '' });
  const [bank, setBank] = useState('');
  const [wallet, setWallet] = useState('');

  // screen state: 'form' | 'processing' | 'success' | 'failed'
  const [stage, setStage] = useState('form');
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);       // the placed order
  const snapshot = useRef({ total: 0 });
  const redirectTimer = useRef(null);

  useEffect(() => () => clearTimeout(redirectTimer.current), []);

  // saved addresses, the offers list and the phone from the profile (so nothing is retyped)
  useEffect(() => {
    api.get('addresses/').then((res) => setSaved(res.data)).catch(() => {});
    api.get('coupons/available/').then((res) => setOffers(res.data)).catch(() => {});
    api.get('profile/').then((res) => setPhone((p) => p || res.data.phone || '')).catch(() => {});
    if (cart.length > 0) {
      api.get(`restaurants/${cart[0].restaurantId}/`).then((res) => setRestaurantInfo(res.data)).catch(() => {});
    }
  }, []);

  // recalculate the bill whenever the cart, coupon, map coordinates, or distance changes
  const cartKey = JSON.stringify(cart.map((c) => [c.id, c.qty]));
  useEffect(() => {
    if (cart.length === 0) return;
    api.post('bill-preview/', {
      restaurant: cart[0].restaurantId,
      items: cart.map((c) => ({ menu_item: c.id, quantity: c.qty })),
      coupon_code: coupon,
      latitude: coords ? Number(coords.lat.toFixed(6)) : null,
      longitude: coords ? Number(coords.lng.toFixed(6)) : null,
      distance_km: distanceKm !== '' ? Number(distanceKm) : null,
    }).then((res) => {
      setBill(res.data);
      if (coupon) {
        setCouponMsg(res.data.coupon_error
          ? { text: res.data.coupon_error, ok: false }
          : { text: `Coupon ${res.data.coupon_code} applied. You save Rs. ${res.data.discount}.`, ok: true });
        if (res.data.coupon_error) setCoupon('');
      }
    }).catch((err) => setError(errorText(err)));
  }, [cartKey, coupon, coords?.lat, coords?.lng, distanceKm]);

  const applyCoupon = (code) => {
    const c = (code ?? couponInput).trim().toUpperCase();
    if (!c) return;
    setCouponInput(c);
    setCouponMsg({ text: '', ok: false });
    setCoupon(c);
  };
  const removeCoupon = () => { setCoupon(''); setCouponInput(''); setCouponMsg({ text: '', ok: false }); };

  const useSaved = (id) => {
    const a = saved.find((x) => String(x.id) === id);
    if (!a) return;
    setAddress(a.address);
    setCoords(a.latitude != null ? { lat: a.latitude, lng: a.longitude } : null);
    if (a.phone) setPhone(a.phone);
  };

  const onPick = ({ address, lat, lng }) => {
    setAddress(address);
    setCoords({ lat, lng });
  };

  // the payment_method value the backend understands
  const paymentCode = method === 'UPI' ? upiApp : method;
  const appName = UPI_APPS.find((a) => a.id === upiApp)?.name;

  const verifyUpi = () => {
    if (UPI_REGEX.test(upiId.trim())) { setUpiVerified(true); setError(''); }
    else { setUpiVerified(false); setError('Please enter a valid UPI ID (for example name@okaxis).'); }
  };

  // quick checks before we show the "processing" screen (the server checks again)
  const checkPayment = () => {
    if (method === 'UPI') {
      if (!UPI_REGEX.test(upiId.trim())) return 'Please enter a valid UPI ID (for example name@okaxis).';
    } else if (method === 'CARD') {
      const num = card.number.replace(/\s/g, '');
      if (num.length < 13) return 'Please enter a valid card number.';
      if (!/^\d{2}\/\d{2}$/.test(card.expiry)) return 'Enter the expiry date as MM/YY.';
      if (!/^\d{3,4}$/.test(card.cvv)) return 'Enter the CVV.';
      if (!card.name.trim()) return 'Enter the name on the card.';
    } else if (method === 'NETBANKING') {
      if (!bank) return 'Please choose your bank.';
    } else if (method === 'WALLET') {
      if (!wallet) return 'Please choose a wallet.';
    }
    return '';
  };

  const processingText = () => {
    if (method === 'UPI') return `Waiting for approval in ${appName}...`;
    if (method === 'CARD') return 'Contacting your bank...';
    if (method === 'NETBANKING') return `Redirecting to ${bank}...`;
    if (method === 'WALLET') return `Opening ${wallet}...`;
    return 'Placing your order...';
  };

  const placeOrder = async (e) => {
    e.preventDefault();
    setError('');
    const problem = checkPayment();
    if (problem) { setError(problem); return; }

    snapshot.current = { total: payable };
    setStage('processing');

    const body = {
      restaurant: cart[0].restaurantId,
      address,
      latitude: coords ? Number(coords.lat.toFixed(6)) : null,
      longitude: coords ? Number(coords.lng.toFixed(6)) : null,
      distance_km: distanceKm !== '' ? Number(distanceKm) : null,
      phone,
      coupon_code: coupon,
      payment_method: paymentCode,
      items: cart.map((c) => ({ menu_item: c.id, quantity: c.qty })),
    };
    if (method === 'UPI') body.upi_id = upiId.trim();
    if (method === 'CARD') {
      body.card_number = card.number.replace(/\s/g, '');
      body.card_expiry = card.expiry;
      body.card_cvv = card.cvv;
      body.card_name = card.name.trim();
    }
    if (method === 'NETBANKING') body.bank = bank;
    if (method === 'WALLET') body.wallet = wallet;

    try {
      // show the "processing" screen for at least 2 seconds, like a real payment
      const [res] = await Promise.all([api.post('orders/', body), wait(method === 'COD' ? 800 : 2200)]);
      setResult(res.data);
      if (saveAddr) {
        api.post('addresses/', {
          label: 'Saved', address, phone, latitude: body.latitude, longitude: body.longitude,
        }).catch(() => {});
      }
      setStage('success');
    } catch (err) {
      await wait(600);
      setError(err.response?.status === 401 ? 'Session expired. Please log in again.' : errorText(err));
      setStage('failed');
    }
  };

  const goToOrders = () => {
    clearTimeout(redirectTimer.current);
    clearCart();
    navigate('/orders');
  };

  if (cart.length === 0 && stage !== 'success') return <p className='empty'>Your cart is empty.</p>;

  const brand = cardBrand(card.number.replace(/\s/g, ''));
  const payable = bill ? bill.total : total;
  const belowMin = bill && !bill.meets_min_order;
  const needsPin = bill?.restaurant_has_location && !coords;
  const outOfRadius = bill && bill.within_delivery_radius === false;
  const payLabel = method === 'COD' ? `Place order (pay Rs. ${payable} on delivery)` : `Pay Rs. ${payable}`;

  return (
    <div className='container checkout-page'>
      <h2 className='page-title'>Checkout</h2>

      <form onSubmit={placeOrder} className='checkout-grid'>
        {/* ---------- left: delivery + payment ---------- */}
        <div>
          <section className='co-card'>
            <h3>1. Delivery address</h3>
            {saved.length > 0 && (
              <>
                <label className='field-label'>Use a saved address</label>
                <select className='co-input' defaultValue='' onChange={(e) => useSaved(e.target.value)}>
                  <option value=''>Choose a saved address</option>
                  {saved.map((a) => <option key={a.id} value={a.id}>{a.label} - {a.address.slice(0, 60)}</option>)}
                </select>
              </>
            )}
            <label className='field-label'>Delivery location (choose on the map)</label>
            <MapPicker onPick={onPick} />
            {restaurantInfo && restaurantInfo.latitude == null && (
              <div style={{ marginTop: 10 }}>
                <label className='field-label'>Delivery Distance from {restaurantInfo.name} (KM)</label>
                <div className='two-col'>
                  <select className='co-input' style={{ marginTop: 0 }} value={distanceKm} onChange={(e) => setDistanceKm(e.target.value)}>
                    <option value=''>0–3 KM (₹20 base)</option>
                    <option value='2'>0 – 3 KM (₹20)</option>
                    <option value='4.5'>3.1 – 6 KM (₹35)</option>
                    <option value='8'>6.1 – 10 KM (₹50)</option>
                    <option value='11'>10.1 – 12 KM (₹60)</option>
                    <option value='14'>Above 12 KM (14 km → ₹80)</option>
                  </select>
                  <input className='co-input' style={{ marginTop: 0 }} type='number' step='0.1' min='0'
                         placeholder='Or enter exact km' value={distanceKm} onChange={(e) => setDistanceKm(e.target.value)} />
                </div>
              </div>
            )}
            <label className='field-label'>Delivery address (you can edit it)</label>
            <textarea className='co-input' placeholder='Door no., street, landmark...' rows={3} value={address}
                      onChange={(e) => setAddress(e.target.value)} required />
            <input className='co-input' placeholder='Phone number' value={phone} inputMode='tel'
                   onChange={(e) => setPhone(e.target.value)} required />
            <label className='check' style={{ marginTop: 10 }}>
              <input type='checkbox' checked={saveAddr} onChange={(e) => setSaveAddr(e.target.checked)} /> Save this address for next time
            </label>
          </section>

          <section className='co-card'>
            <h3>2. Choose payment method</h3>
            <p className='demo-note'>
              🧪 <b>Demo payment.</b> This project uses a simulated payment gateway - no real money is charged and no
              real card or UPI is contacted. Test card: 4242 4242 4242 4242.
            </p>
            <div className='pay-layout'>
              <div className='pay-menu' role='tablist'>
                {METHODS.map((m) => (
                  <button type='button' key={m.key} role='tab' aria-selected={method === m.key}
                          className={method === m.key ? 'pay-tab active' : 'pay-tab'}
                          onClick={() => { setMethod(m.key); setError(''); }}>
                    <span className='pay-icon'>{m.icon}</span>
                    <span><b>{m.name}</b><small>{m.hint}</small></span>
                  </button>
                ))}
              </div>

              <div className='pay-panel'>
                {method === 'UPI' && (
                  <>
                    <p className='panel-title'>Pay using a UPI app</p>
                    <div className='upi-apps'>
                      {UPI_APPS.map((a) => (
                        <button type='button' key={a.id}
                                className={upiApp === a.id ? 'upi-app selected' : 'upi-app'}
                                onClick={() => { setUpiApp(a.id); setUpiVerified(false); }}>
                          <span className='upi-logo' style={{ background: a.color }}>{a.logo}</span>
                          <span>{a.name}</span>
                        </button>
                      ))}
                    </div>
                    <label className='field-label'>Enter your {appName} UPI ID</label>
                    <div className='upi-row'>
                      <input className='co-input' placeholder={`e.g. 9876543210@${UPI_APPS.find((a) => a.id === upiApp).handle}`}
                             value={upiId} autoCapitalize='none' autoComplete='off'
                             onChange={(e) => { setUpiId(e.target.value); setUpiVerified(false); }} />
                      <button type='button' className='btn btn-outline' onClick={verifyUpi}>Verify</button>
                    </div>
                    {upiVerified && <p className='verified'>✔ UPI ID looks good</p>}
                    <p className='muted'>A payment request will be sent to {appName}. Approve it with your UPI PIN.</p>
                  </>
                )}

                {method === 'CARD' && (
                  <>
                    <p className='panel-title'>Add a credit or debit card</p>
                    <div className='card-preview'>
                      <div className='card-brand'>{brand || 'CARD'}</div>
                      <div className='card-num'>{card.number || '•••• •••• •••• ••••'}</div>
                      <div className='card-meta'>
                        <span>{card.name || 'NAME ON CARD'}</span>
                        <span>{card.expiry || 'MM/YY'}</span>
                      </div>
                    </div>
                    <input className='co-input' placeholder='Card number' inputMode='numeric' autoComplete='cc-number'
                           value={card.number} onChange={(e) => setCard({ ...card, number: formatCard(e.target.value) })} />
                    <div className='two-col'>
                      <input className='co-input' placeholder='MM/YY' inputMode='numeric' autoComplete='cc-exp'
                             value={card.expiry} onChange={(e) => setCard({ ...card, expiry: formatExpiry(e.target.value) })} />
                      <input className='co-input' placeholder='CVV' type='password' inputMode='numeric' autoComplete='cc-csc'
                             maxLength={4} value={card.cvv}
                             onChange={(e) => setCard({ ...card, cvv: e.target.value.replace(/\D/g, '') })} />
                    </div>
                    <input className='co-input' placeholder='Name on card' autoComplete='cc-name'
                           value={card.name} onChange={(e) => setCard({ ...card, name: e.target.value })} />
                    <p className='muted'>🔒 Your card number and CVV are never saved.</p>
                  </>
                )}

                {method === 'NETBANKING' && (
                  <>
                    <p className='panel-title'>Select your bank</p>
                    <div className='bank-grid'>
                      {BANKS.slice(0, 6).map((b) => (
                        <button type='button' key={b} className={bank === b ? 'bank-tile selected' : 'bank-tile'}
                                onClick={() => setBank(b)}>
                          <span className='bank-icon'>🏦</span>{b}
                        </button>
                      ))}
                    </div>
                    <label className='field-label'>Other banks</label>
                    <select className='co-input' value={bank} onChange={(e) => setBank(e.target.value)}>
                      <option value=''>Select a bank</option>
                      {BANKS.map((b) => <option key={b} value={b}>{b}</option>)}
                    </select>
                  </>
                )}

                {method === 'WALLET' && (
                  <>
                    <p className='panel-title'>Pay with a wallet</p>
                    <div className='wallet-list'>
                      {WALLETS.map((w) => (
                        <label key={w} className={wallet === w ? 'pay-option selected' : 'pay-option'}>
                          <input type='radio' name='wallet' checked={wallet === w} onChange={() => setWallet(w)} />
                          <span className='pay-icon'>👛</span><b>{w}</b>
                        </label>
                      ))}
                    </div>
                  </>
                )}

                {method === 'COD' && (
                  <>
                    <p className='panel-title'>Pay on delivery</p>
                    <p className='muted'>
                      Pay in cash or by UPI to the delivery partner when your food arrives.
                      Please keep the exact amount ready: <b>Rs. {payable}</b>.
                    </p>
                  </>
                )}
              </div>
            </div>
          </section>
        </div>

        {/* ---------- right: bill ---------- */}
        <aside className='co-card bill-card'>
          <h3>Order summary</h3>
          {cart.map((c) => (
            <div key={c.id} className='bill-row'>
              <span>{c.name} <small>x {c.qty}</small></span>
              <span>Rs. {c.price * c.qty}</span>
            </div>
          ))}

          <div className='coupon-box'>
            {coupon && couponMsg.ok ? (
              <div className='coupon-applied'>🏷 {coupon} <button type='button' className='link-btn' onClick={removeCoupon}>Remove</button></div>
            ) : (
              <div className='upi-row'>
                <input className='co-input' placeholder='Coupon code' value={couponInput} autoCapitalize='characters'
                       onChange={(e) => setCouponInput(e.target.value)}
                       onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); applyCoupon(); } }} />
                <button type='button' className='btn btn-outline' onClick={() => applyCoupon()}>Apply</button>
              </div>
            )}
            {couponMsg.text && <p className={couponMsg.ok ? 'verified' : 'error'}>{couponMsg.text}</p>}
            {!coupon && offers.length > 0 && (
              <div className='offer-list'>
                {offers.map((o) => (
                  <button type='button' key={o.id} className='offer-chip' onClick={() => applyCoupon(o.code)} title={o.description}>
                    <b>{o.code}</b> {o.description}
                  </button>
                ))}
              </div>
            )}
          </div>

          {bill && (
            <>
              <div className='bill-row'><span>Food total</span><span>Rs. {bill.subtotal}</span></div>
              {Number(bill.discount) > 0 && <div className='bill-row discount'><span>Coupon {bill.coupon_code}</span><span>- Rs. {bill.discount}</span></div>}
              <div className='bill-row'>
                <span>Delivery fee{bill.distance_km != null ? ` (${bill.distance_km} km)` : ' (0–3 KM base)'}</span>
                <span>Rs. {bill.delivery_fee}</span>
              </div>
              <div className='bill-row'><span>CGST (9%)</span><span>Rs. {bill.cgst}</span></div>
              <div className='bill-row'><span>SGST (9%)</span><span>Rs. {bill.sgst}</span></div>
              <div className='slab-box compact'>
                <b>Distance Delivery Charges</b>
                <div className='slab-grid'>
                  {DELIVERY_SLABS.map((s) => (
                    <div key={s.range} className='slab-row'>
                      <span>{s.range}</span>
                      <b>{s.charge}</b>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}
          <div className='bill-row bill-total'>
            <span>To pay</span><span>Rs. {payable}</span>
          </div>
          {bill && <p className='muted'>Includes total GST 18%: Rs. {bill.gst}</p>}
          {needsPin && (
            <p className='warn-box' style={{ marginTop: 10 }}>
              📍 Select your delivery location on the map to calculate exact km delivery fee (up to 20 km).
            </p>
          )}
          {outOfRadius && (
            <p className='error' style={{ marginTop: 10 }}>{bill.delivery_radius_error}</p>
          )}
          {belowMin && (
            <p className='error'>Minimum order is Rs. {bill.min_order}. Add Rs. {(Number(bill.min_order) - Number(bill.subtotal)).toFixed(2)} more to place this order.</p>
          )}
          <button type='submit' className='btn btn-block' disabled={stage !== 'form' || !bill || belowMin || needsPin || outOfRadius}>{payLabel}</button>
          {error && stage === 'form' && <p className='error'>{error}</p>}
          <p className='muted secure-note'>🔒 Secure checkout (demo payment)</p>
        </aside>
      </form>

      {/* ---------- full-screen payment status ---------- */}
      {stage !== 'form' && (
        <div className='pay-overlay'>
          <div className='pay-status'>
            {stage === 'processing' && (
              <>
                <div className='spinner' />
                <h3>{processingText()}</h3>
                <p className='muted'>Do not press back or refresh this page.</p>
                <p className='pay-amount'>Rs. {snapshot.current.total}</p>
              </>
            )}
            {stage === 'success' && result && (
              <>
                <div className='tick'>✔</div>
                <h3>{result.payment_status === 'PAID' ? 'Payment successful!' : 'Order placed!'}</h3>
                <p className='pay-amount'>Rs. {result.total}</p>
                <p className='muted'>Order #{result.id} from {result.restaurant_name}</p>
                {result.payment_ref && (
                  <p className='muted'>Paid via {result.payment_method_label}{result.payment_detail ? ` (${result.payment_detail})` : ''}<br />
                    Transaction ID: <b>{result.payment_ref}</b></p>
                )}
                <p className='muted'>The bill has been sent to your email (if your account has one).</p>
                <button type='button' className='btn btn-block' onClick={() => setShowBill(true)}>View bill</button>
                <button type='button' className='btn btn-outline btn-block' style={{ marginTop: 8 }} onClick={goToOrders}>Track my order</button>
              </>
            )}
            {stage === 'failed' && (
              <>
                <div className='cross'>✖</div>
                <h3>Payment failed</h3>
                <p className='error'>{error}</p>
                <button type='button' className='btn btn-block' onClick={() => setStage('form')}>Try again</button>
                <button type='button' className='btn btn-outline btn-block' style={{ marginTop: 8 }}
                        onClick={() => { setMethod('COD'); setError(''); setStage('form'); }}>
                  Pay on delivery instead
                </button>
              </>
            )}
          </div>
        </div>
      )}
      {showBill && result && <BillModal order={result} onClose={() => setShowBill(false)} />}
    </div>
  );
}
