import Link from "next/link";

type StockItem = {
  id: string;
  name: string;
  quantity: number;
  primary_identifier: string | null;
};

export function LocationDetails({ items }: { items: StockItem[] }) {
  if (items.length === 0) {
    return <p>No fictional parts are assigned to this location.</p>;
  }

  return (
    <div className="stock-table-wrap">
      <table className="stock-table">
        <thead>
          <tr>
            <th scope="col">Part name</th>
            <th scope="col">Primary identifier</th>
            <th scope="col">Current quantity</th>
          </tr>
        </thead>
        <tbody>
          {items.map((item) => (
            <tr key={item.id}>
              <td>
                <Link
                  href={`/stock?search=${encodeURIComponent(item.name)}&highlight=${encodeURIComponent(item.id)}`}
                >
                  {item.name}
                </Link>
              </td>
              <td>{item.primary_identifier ?? "Not provided"}</td>
              <td>{item.quantity}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
