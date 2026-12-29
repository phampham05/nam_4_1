import MaterialIcon from '../../components/MaterialIcon.jsx';

/** Ảnh bìa sách; không có ảnh -> khung xám có icon */
export default function BookCover({ src, title, className = '' }) {
  return (
    <div className={`flex items-center justify-center overflow-hidden bg-slate-100 ${className}`}>
      {src ? (
        <img src={src} alt={title ? `Bìa sách ${title}` : ''} className="h-full w-full object-cover" loading="lazy" />
      ) : (
        <MaterialIcon className="text-4xl text-slate-300">menu_book</MaterialIcon>
      )}
    </div>
  );
}
