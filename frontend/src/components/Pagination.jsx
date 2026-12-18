// Previous / Next buttons for the paginated lists. `count` = total rows from the API.
export default function Pagination({ page, count, pageSize, onChange }) {
  const pages = Math.max(1, Math.ceil(count / pageSize));
  if (pages <= 1) return null;
  return (
    <div className='pagination'>
      <button className='btn btn-outline' disabled={page <= 1} onClick={() => onChange(page - 1)}>← Previous</button>
      <span>Page {page} of {pages}</span>
      <button className='btn btn-outline' disabled={page >= pages} onClick={() => onChange(page + 1)}>Next →</button>
    </div>
  );
}
