const EARTH_RADIUS: f64 = 6_371_008.8;
#[no_mangle]
pub extern "C" fn distance_meters(lat1:f64,lng1:f64,lat2:f64,lng2:f64)->f64 {
    if ![lat1,lng1,lat2,lng2].iter().all(|v|v.is_finite()) || lat1.abs()>90.0 || lat2.abs()>90.0 || lng1.abs()>180.0 || lng2.abs()>180.0 {return f64::NAN;}
    let a=((lat2-lat1).to_radians()/2.0).sin().powi(2)+lat1.to_radians().cos()*lat2.to_radians().cos()*((lng2-lng1).to_radians()/2.0).sin().powi(2);
    2.0*EARTH_RADIUS*a.clamp(0.0,1.0).sqrt().asin()
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test] fn zero(){assert_eq!(distance_meters(0.,0.,0.,0.),0.);}
    #[test] fn degree(){assert!((distance_meters(0.,0.,0.,1.)-111_195.08).abs()<0.1);}
    #[test] fn invalid(){assert!(distance_meters(91.,0.,0.,0.).is_nan());}
}
