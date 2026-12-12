// University logo from https://www.guc.edu.eg/img/guc_logo.png.
import gucLogo from "../../assets/guc-logo.png";

export function FormsBrand() {
    return (
        <div className="forms-brand">
            <img src={gucLogo} alt="German University in Cairo" width={186} height={82} />
            <span>Forms</span>
        </div>
    );
}
